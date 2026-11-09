use crate::sidecar::{
    base_connector,
    http::{app_error::AppError, AppState},
    services::settings,
};
use axum::{
    extract::State,
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use std::sync::Arc;

pub fn router() -> Router<Arc<AppState>> {
    Router::new()
        .route("/api/bridge", get(status))
        .route("/api/bridge/secret", post(save_secret))
        .merge(super::server_authorization::base_connector_router())
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Status {
    #[serde(flatten)]
    health: base_connector::BridgeHealth,
    secret_configured: bool,
}
async fn status(State(state): State<Arc<AppState>>) -> Json<Status> {
    // Settings polls this endpoint. OAuth pairing never uses the legacy
    // connection secret, so do not provoke a Keychain prompt on each poll.
    let legacy_mode = settings::get_settings(&state.db)
        .map(|settings| !settings.bridge.paired)
        .unwrap_or(false);
    Json(Status {
        health: state.bridge_status.read().await.clone(),
        secret_configured: legacy_mode && base_connector::has_secret(),
    })
}
#[derive(Deserialize)]
struct Input {
    secret: String,
}
async fn save_secret(Json(input): Json<Input>) -> Result<Json<serde_json::Value>, AppError> {
    base_connector::store_secret(&input.secret).map_err(AppError::internal)?;
    Ok(Json(serde_json::json!({"saved": true})))
}
