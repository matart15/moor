//! Full owner API -> virtual MCP tool -> local HTTP API -> owner deletion cycle.
use super::*;
use axum::{extract::Query, http::HeaderMap, routing::get};
use serde_json::{json, Value};
use std::{collections::HashMap, time::Duration};

#[tokio::test]
async fn owner_managed_api_adapter_executes_and_disappears_on_delete() {
    let provider = Router::new().route(
        "/v1/status",
        get(
            |headers: HeaderMap, Query(query): Query<HashMap<String, String>>| async move {
                Json(json!({
                    "authenticated": headers.get("authorization")
                        .and_then(|v| v.to_str().ok()) == Some("Bearer test-adapter-secret"),
                    "service": query.get("service").cloned().unwrap_or_default(),
                }))
            },
        ),
    );
    let provider_listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let provider_addr = provider_listener.local_addr().unwrap();
    let provider_task = tokio::spawn(async move {
        axum::serve(provider_listener, provider).await.unwrap();
    });
    let data_dir = std::env::temp_dir().join(format!("moor-adapter-e2e-{}", uuid::Uuid::new_v4()));
    let state = AppState::for_test(&data_dir);
    crate::sidecar::db::profile_repo::ProfileRepository::new(&state.db)
        .seed_default()
        .unwrap();
    let gateway_listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let gateway = format!("http://{}", gateway_listener.local_addr().unwrap());
    let gateway_task = tokio::spawn(async move {
        axum::serve(gateway_listener, create_app(state))
            .await
            .unwrap();
    });
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(3))
        .build()
        .unwrap();

    let unauthenticated = client
        .get(format!("{gateway}/api/adapters"))
        .send()
        .await
        .unwrap();
    assert_eq!(unauthenticated.status(), StatusCode::FORBIDDEN);

    let credentials = client
        .post(format!("{gateway}/api/adapters/credentials"))
        .header("x-moor-token", "test-token")
        .json(&json!({"secret":"test-adapter-secret"}))
        .send()
        .await
        .unwrap();
    assert_eq!(credentials.status(), StatusCode::CREATED);
    let reference = credentials.json::<Value>().await.unwrap()["credentialRef"]
        .as_str()
        .unwrap()
        .to_owned();
    assert!(reference.starts_with("adapter:"));

    let definition = json!({
        "name": "Test Status API", "toolName": "check_status",
        "description": "Read the local test service status", "riskLevel":"safe",
        "inputSchema": {"type":"object","properties":{"service":{"type":"string"}},
                        "required":["service"],"additionalProperties":false},
        "adapter": {"kind":"api", "baseUrl":format!("http://{provider_addr}"),
                    "path":"/v1/status", "method":"GET",
                    "queryFields":{"service":"service"},"bodyFields":[],
                    "allowLocalHttp":true,"timeoutMs":1000,"maxResponseBytes":4096,
                    "credentialRef":reference}
    });
    let created = client
        .post(format!("{gateway}/api/adapters"))
        .header("x-moor-token", "test-token")
        .json(&definition)
        .send()
        .await
        .unwrap();
    assert_eq!(created.status(), StatusCode::CREATED);
    let created = created.json::<Value>().await.unwrap();
    let adapter_id = created["id"].as_str().unwrap().to_owned();
    assert!(!created.to_string().contains("test-adapter-secret"));

    let initialize = client
        .post(format!("{gateway}/mcp"))
        .header("accept", "application/json")
        .json(
            &json!({"jsonrpc":"2.0", "id":1,"method":"initialize","params":{
                "protocolVersion":"2025-03-26","capabilities":{},
                "clientInfo":{"name":"adapter-e2e","version":"1"}
            }}),
        )
        .send()
        .await
        .unwrap();
    assert_eq!(initialize.status(), StatusCode::OK);
    let session_id = initialize
        .headers()
        .get("mcp-session-id")
        .unwrap()
        .to_str()
        .unwrap()
        .to_owned();
    let list = |id: u64| {
        client
            .post(format!("{gateway}/mcp"))
            .header("accept", "application/json")
            .header("mcp-session-id", session_id.as_str())
            .header("mcp-protocol-version", "2025-03-26")
            .json(&json!({"jsonrpc":"2.0", "id":id,"method":"tools/list", "params":{}}))
    };
    let listed = list(20)
        .send()
        .await
        .unwrap()
        .json::<Value>()
        .await
        .unwrap();
    assert!(listed["result"]["tools"]
        .as_array()
        .unwrap()
        .iter()
        .any(|tool| tool["name"] == "test_status_api__check_status"));

    let call = |id: u64| {
        client
            .post(format!("{gateway}/mcp"))
            .header("accept", "application/json")
            .header("mcp-session-id", session_id.as_str())
            .header("mcp-protocol-version", "2025-03-26")
            .json(&json!({"jsonrpc":"2.0", "id":id,"method":"tools/call",
                      "params":{"name":"test_status_api__check_status",
                                "arguments":{"service":"crm"}}}))
    };
    let result = call(2).send().await.unwrap().json::<Value>().await.unwrap();
    let content = result["result"]["content"][0]["text"].as_str().unwrap();
    let response: Value = serde_json::from_str(content).unwrap();
    assert_eq!(response, json!({"authenticated":true,"service":"crm"}));
    assert!(!result.to_string().contains("test-adapter-secret"));

    let removed = client
        .delete(format!("{gateway}/api/adapters/{adapter_id}"))
        .header("x-moor-token", "test-token")
        .send()
        .await
        .unwrap();
    assert_eq!(removed.status(), StatusCode::OK);
    let after = call(3).send().await.unwrap().json::<Value>().await.unwrap();
    let unlisted = list(21)
        .send()
        .await
        .unwrap()
        .json::<Value>()
        .await
        .unwrap();
    assert!(!unlisted["result"]["tools"]
        .as_array()
        .unwrap()
        .iter()
        .any(|tool| tool["name"] == "test_status_api__check_status"));
    assert!(
        after.get("error").is_some(),
        "deleted adapter still callable: {after}"
    );

    let credential_removed = client
        .delete(format!("{gateway}/api/adapters/credentials"))
        .header("x-moor-token", "test-token")
        .json(&json!({"credentialRef":reference}))
        .send()
        .await
        .unwrap();
    assert_eq!(credential_removed.status(), StatusCode::OK);

    gateway_task.abort();
    provider_task.abort();
    let _ = gateway_task.await;
    let _ = provider_task.await;
    let _ = std::fs::remove_dir_all(data_dir);
}
