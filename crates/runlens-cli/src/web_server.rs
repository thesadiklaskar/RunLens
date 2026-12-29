use axum::{
    extract::{Path as AxumPath, Query, Request, State},
    http::{header, StatusCode},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::get,
    Json, Router,
};
use rand::RngCore;
use serde::Deserialize;
use std::path::PathBuf;
use std::sync::Arc;

use runlens_core::cas::CasStore;
use runlens_core::db::RunDatabase;
use runlens_core::diff::{compare_runs, get_run_details};
use runlens_core::vault_mgr::{get_vault_status, load_active_vault_key};
use runlens_core::{DB_FILE, OBJECTS_DIR, RUNLENS_DIR};

#[derive(Clone)]
struct AppState {
    workspace_root: PathBuf,
    bearer_token: String,
}

#[derive(Deserialize)]
struct DiffQuery {
    a: String,
    b: String,
}

async fn auth_middleware(
    State(state): State<Arc<AppState>>,
    req: Request,
    next: Next,
) -> Result<Response, StatusCode> {
    // Allow static UI shell on root/assets; require token on /api/*
    if !req.uri().path().starts_with("/api/") {
        return Ok(next.run(req).await);
    }
    let auth_header = req
        .headers()
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok());

    let expected = format!("Bearer {}", state.bearer_token);
    if auth_header == Some(expected.as_str()) {
        Ok(next.run(req).await)
    } else {
        Err(StatusCode::UNAUTHORIZED)
    }
}

async fn api_runs(State(state): State<Arc<AppState>>) -> impl IntoResponse {
    let db_path = state.workspace_root.join(RUNLENS_DIR).join(DB_FILE);
    match RunDatabase::open(&db_path).and_then(|db| db.list_runs(200)) {
        Ok(runs) => Json(runs).into_response(),
        Err(e) => (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()).into_response(),
    }
}

async fn api_run_detail(
    State(state): State<Arc<AppState>>,
    AxumPath(id): AxumPath<String>,
) -> impl IntoResponse {
    let rl = state.workspace_root.join(RUNLENS_DIR);
    let db_res = RunDatabase::open(&rl.join(DB_FILE));
    let cas = CasStore::new(rl.join(OBJECTS_DIR));
    let vkey = load_active_vault_key(&state.workspace_root, None)
        .ok()
        .flatten();
    match db_res.and_then(|db| get_run_details(&db, &cas, &id, vkey.as_ref())) {
        Ok(details) => Json(details).into_response(),
        Err(e) => (StatusCode::NOT_FOUND, e.to_string()).into_response(),
    }
}

async fn api_diff(
    State(state): State<Arc<AppState>>,
    Query(q): Query<DiffQuery>,
) -> impl IntoResponse {
    let rl = state.workspace_root.join(RUNLENS_DIR);
    let db_res = RunDatabase::open(&rl.join(DB_FILE));
    let cas = CasStore::new(rl.join(OBJECTS_DIR));
    let vkey = load_active_vault_key(&state.workspace_root, None)
        .ok()
        .flatten();
    match db_res.and_then(|db| compare_runs(&db, &cas, &q.a, &q.b, vkey.as_ref())) {
        Ok(diff) => Json(diff).into_response(),
        Err(e) => (StatusCode::BAD_REQUEST, e.to_string()).into_response(),
    }
}

async fn api_verify(State(state): State<Arc<AppState>>) -> impl IntoResponse {
    let db_path = state.workspace_root.join(RUNLENS_DIR).join(DB_FILE);
    match RunDatabase::open(&db_path).and_then(|db| db.verify_audit_chain()) {
        Ok(rep) => Json(rep).into_response(),
        Err(e) => (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()).into_response(),
    }
}

async fn api_redactions(State(state): State<Arc<AppState>>) -> impl IntoResponse {
    let db_path = state.workspace_root.join(RUNLENS_DIR).join(DB_FILE);
    match RunDatabase::open(&db_path).and_then(|db| db.list_redactions(100)) {
        Ok(list) => Json(list).into_response(),
        Err(e) => (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()).into_response(),
    }
}

async fn api_artifact_blob(
    State(state): State<Arc<AppState>>,
    AxumPath(hash): AxumPath<String>,
) -> impl IntoResponse {
    let cas = CasStore::new(state.workspace_root.join(RUNLENS_DIR).join(OBJECTS_DIR));
    let vkey = load_active_vault_key(&state.workspace_root, None)
        .ok()
        .flatten();
    match cas.get_bytes(&hash, vkey.as_ref()) {
        Ok(bytes) => (StatusCode::OK, bytes).into_response(),
        Err(e) => (StatusCode::NOT_FOUND, e.to_string()).into_response(),
    }
}

async fn api_vault(State(state): State<Arc<AppState>>) -> impl IntoResponse {
    Json(get_vault_status(&state.workspace_root))
}

async fn api_stats(State(state): State<Arc<AppState>>) -> impl IntoResponse {
    let rl = state.workspace_root.join(RUNLENS_DIR);
    let db_path = rl.join(DB_FILE);
    let cas = CasStore::new(rl.join(OBJECTS_DIR));
    match RunDatabase::open(&db_path).and_then(|db| db.get_storage_stats(&cas, &db_path)) {
        Ok(stats) => Json(stats).into_response(),
        Err(e) => (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()).into_response(),
    }
}

pub async fn serve_web_ui(workspace_root: PathBuf, port: u16) -> anyhow::Result<()> {
    let mut token_bytes = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut token_bytes);
    let bearer_token = hex::encode(token_bytes);

    let state = Arc::new(AppState {
        workspace_root,
        bearer_token: bearer_token.clone(),
    });

    let app = Router::new()
        .route("/api/runs", get(api_runs))
        .route("/api/runs/:id", get(api_run_detail))
        .route("/api/diff", get(api_diff))
        .route("/api/verify", get(api_verify))
        .route("/api/redactions", get(api_redactions))
        .route("/api/stats", get(api_stats))
        .route("/api/vault", get(api_vault))
        .route("/api/artifacts/:hash", get(api_artifact_blob))
        .layer(middleware::from_fn_with_state(
            state.clone(),
            auth_middleware,
        ))
        .with_state(state);

    let addr = format!("127.0.0.1:{port}");
    println!("RunLens Headless API Server listening on http://{addr}");
    println!("Security Token (256-bit ephemeral): {bearer_token}");
    println!("Use the RunLens Desktop App or pass Authorization: Bearer <token> for /api/*");

    let listener = tokio::net::TcpListener::bind(&addr).await?;
    axum::serve(listener, app).await?;
    Ok(())
}
