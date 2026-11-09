use crate::sidecar::http::{app_error::AppError, AppState};
use crate::sidecar::services::server_authorization::{AuthorizationSnapshot, RevocationResult};
use axum::{
    extract::{Path, State},
    response::Json,
    routing::{get, post, put},
    Router,
};
use serde::Deserialize;
use serde_json::Value;
use std::sync::Arc;

pub fn router() -> Router<Arc<AppState>> {
    Router::new()
        .route(
            "/api/servers/{id}/authorization",
            get(snapshot).delete(revoke),
        )
        .route(
            "/api/servers/{id}/authorization/client",
            put(register_client),
        )
        .route("/api/servers/{id}/authorization/start", post(start))
}

// Connector-owned endpoints. The OAuth subject is not an MCP server ID.
pub fn base_connector_router() -> Router<Arc<AppState>> {
    Router::new()
        .route(
            "/api/bridge/authorization",
            get(base_snapshot).delete(base_revoke),
        )
        .route(
            "/api/bridge/authorization/client",
            put(base_register_client),
        )
        .route("/api/bridge/authorization/start", post(base_start))
}

async fn base_snapshot(
    State(state): State<Arc<AppState>>,
) -> Result<Json<AuthorizationSnapshot>, AppError> {
    state
        .server_manager
        .authorization()
        .snapshot(crate::sidecar::base_connector::BASE_AUTH_ID)
        .await
        .map(Json)
        .map_err(AppError::internal)
}

async fn base_revoke(
    State(state): State<Arc<AppState>>,
) -> Result<Json<RevocationResult>, AppError> {
    state
        .server_manager
        .authorization()
        .revoke(crate::sidecar::base_connector::BASE_AUTH_ID)
        .await
        .map(Json)
        .map_err(AppError::credential_cleanup)
}

async fn base_register_client(
    State(state): State<Arc<AppState>>,
    Json(body): Json<ClientBody>,
) -> Result<Json<AuthorizationSnapshot>, AppError> {
    state
        .server_manager
        .authorization()
        .register_client(
            crate::sidecar::base_connector::BASE_AUTH_ID,
            &body.client_id,
            body.client_secret.as_deref(),
        )
        .await
        .map(Json)
        .map_err(AppError::validation)
}

async fn base_start(
    State(state): State<Arc<AppState>>,
    body: Option<Json<StartBody>>,
) -> Result<Json<Value>, AppError> {
    let client_id = body.and_then(|body| body.0.client_id);
    state
        .server_manager
        .authorization()
        .start(
            crate::sidecar::base_connector::BASE_AUTH_ID,
            client_id.as_deref(),
        )
        .await
        .map(Json)
        .map_err(|error| {
            AppError::upstream("OAUTH_START_FAILED", error, "Failed to authorize Base.")
        })
}

async fn snapshot(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
) -> Result<Json<AuthorizationSnapshot>, AppError> {
    state
        .server_manager
        .authorization()
        .snapshot(&id)
        .await
        .map(Json)
        .map_err(AppError::internal)
}

async fn revoke(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
) -> Result<Json<RevocationResult>, AppError> {
    state
        .server_manager
        .authorization()
        .revoke(&id)
        .await
        .map(Json)
        .map_err(AppError::credential_cleanup)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ClientBody {
    client_id: String,
    client_secret: Option<String>,
}

async fn register_client(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
    Json(body): Json<ClientBody>,
) -> Result<Json<AuthorizationSnapshot>, AppError> {
    state
        .server_manager
        .authorization()
        .register_client(&id, &body.client_id, body.client_secret.as_deref())
        .await
        .map(Json)
        .map_err(AppError::validation)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct StartBody {
    client_id: Option<String>,
}

async fn start(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
    body: Option<Json<StartBody>>,
) -> Result<Json<Value>, AppError> {
    let client_id = body.and_then(|body| body.0.client_id);
    state
        .server_manager
        .authorization()
        .start(&id, client_id.as_deref())
        .await
        .map(Json)
        .map_err(|error| {
            AppError::upstream(
                "OAUTH_START_FAILED",
                error,
                "Failed to start OAuth authorization. Check the Server and try again.",
            )
        })
}
