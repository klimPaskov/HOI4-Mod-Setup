//! One live check against the improvement loop store. Ignored by default, so
//! no ordinary test run reaches the network. Run it on purpose with
//! `cargo test -p hoi4-mod-setup --test usage_live -- --ignored`, as the
//! `Usage store live check` workflow does.
//!
//! It posts one valid test record under a fresh random install id, then
//! deletes that install id, so the store keeps nothing from the run.

use hoi4_mod_setup::usage_data::{
    setup_run_record, validate, HttpTransport, SetupRun, Transport, ENDPOINT,
};

#[test]
#[ignore = "reaches the live store; run with --ignored"]
fn the_live_store_accepts_a_setup_record_and_deletes_its_install() {
    let endpoint = std::env::var("HOI4_USAGE_ENDPOINT").unwrap_or_else(|_| ENDPOINT.to_owned());
    let install_id = uuid::Uuid::new_v4().to_string();
    let record = setup_run_record(&install_id, SetupRun::Install, "worked", "none", 0, 1);
    assert_eq!(validate(&record), Vec::<String>::new());
    let transport = HttpTransport::new();
    let body = serde_json::to_vec(&[record]).unwrap();
    let (status, answer) = transport.post(&endpoint, &body);
    assert!(
        (200..300).contains(&status),
        "POST answered {status}: {answer}"
    );
    assert_eq!(answer["accepted"], 1, "{answer}");
    let (status, answer) = transport.delete(&format!("{endpoint}?install_id={install_id}"));
    assert!(
        (200..300).contains(&status),
        "DELETE answered {status}: {answer}"
    );
    assert!(
        answer["deleted"]
            .as_u64()
            .is_some_and(|deleted| deleted >= 1),
        "{answer}"
    );
}
