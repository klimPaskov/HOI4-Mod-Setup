use crate::models::{CredentialReference, Platform};
use crate::security::{redact_secrets, validate_env_name};
use crate::AppError;
pub use hoi4_setup_core::manifest::MESHY_ENVIRONMENT_NAME;
use std::collections::BTreeMap;
use uuid::Uuid;

pub const AI_PROVIDER_ENVIRONMENT_NAME: &str = "AI_PROVIDER_API_KEY";
pub const IMAGE_GENERATION_ENVIRONMENT_NAME: &str = "IMAGE_GENERATION_API_KEY";
const MAX_SECRET_INPUT_BYTES: usize = 64 * 1024;
const MESHY_STABLE_REFERENCE: &str = "credential://meshy_api_key/default";
#[cfg(any(target_os = "windows", target_os = "macos", target_os = "linux"))]
#[cfg_attr(
    not(any(feature = "os-keyring", target_os = "windows")),
    allow(dead_code)
)]
const KEYRING_SERVICE: &str = "com.hoops-mccann-dev.hoi4-mod-setup";

pub trait CredentialStore {
    fn save(&self, name: &str, value: &str) -> Result<CredentialReference, AppError>;
    fn save_scoped(
        &self,
        name: &str,
        scope: &str,
        value: &str,
    ) -> Result<CredentialReference, AppError>;
    fn read(&self, reference: &CredentialReference) -> Result<String, AppError>;
    fn delete(&self, reference: &CredentialReference) -> Result<(), AppError>;
}

/// A shared store is a store, so a server can hand one secret-store adapter
/// to every session as `Arc<dyn CredentialStore + Send + Sync>`.
impl<T: CredentialStore + ?Sized> CredentialStore for std::sync::Arc<T> {
    fn save(&self, name: &str, value: &str) -> Result<CredentialReference, AppError> {
        (**self).save(name, value)
    }

    fn save_scoped(
        &self,
        name: &str,
        scope: &str,
        value: &str,
    ) -> Result<CredentialReference, AppError> {
        (**self).save_scoped(name, scope, value)
    }

    fn read(&self, reference: &CredentialReference) -> Result<String, AppError> {
        (**self).read(reference)
    }

    fn delete(&self, reference: &CredentialReference) -> Result<(), AppError> {
        (**self).delete(reference)
    }
}

/// A store that holds nothing and refuses every request. A service that needs
/// no provider credential (the free assistant, a local endpoint, or a caller
/// that runs analysis itself) uses it so no ambient store is ever consulted.
#[derive(Debug, Clone, Copy, Default)]
pub struct DeniedCredentialStore;

impl DeniedCredentialStore {
    fn refusal() -> AppError {
        AppError::Credential("no credential store is available to this service".into())
    }
}

impl CredentialStore for DeniedCredentialStore {
    fn save(&self, _name: &str, _value: &str) -> Result<CredentialReference, AppError> {
        Err(Self::refusal())
    }

    fn save_scoped(
        &self,
        _name: &str,
        _scope: &str,
        _value: &str,
    ) -> Result<CredentialReference, AppError> {
        Err(Self::refusal())
    }

    fn read(&self, _reference: &CredentialReference) -> Result<String, AppError> {
        Err(Self::refusal())
    }

    fn delete(&self, _reference: &CredentialReference) -> Result<(), AppError> {
        Err(Self::refusal())
    }
}

#[derive(Default, Clone)]
pub struct MemoryCredentialStore {
    values: std::sync::Arc<std::sync::Mutex<BTreeMap<String, String>>>,
}

impl CredentialStore for MemoryCredentialStore {
    fn save(&self, name: &str, value: &str) -> Result<CredentialReference, AppError> {
        validate_secret_input(name, value)?;
        let reference = CredentialReference {
            name: name.into(),
            provider: provider_name(Platform::current()).into(),
            reference: if name == MESHY_ENVIRONMENT_NAME {
                MESHY_STABLE_REFERENCE.into()
            } else {
                format!(
                    "credential://{}/{}",
                    name.to_ascii_lowercase(),
                    Uuid::new_v4()
                )
            },
            provider_id: None,
        };
        self.values
            .lock()
            .map_err(|_| AppError::Credential("credential store lock poisoned".into()))?
            .insert(reference.reference.clone(), value.to_string());
        Ok(reference)
    }

    fn save_scoped(
        &self,
        name: &str,
        scope: &str,
        value: &str,
    ) -> Result<CredentialReference, AppError> {
        validate_secret_input(name, value)?;
        validate_provider_scope(scope)?;
        let reference = CredentialReference {
            name: name.into(),
            provider: provider_name(Platform::current()).into(),
            reference: format!("credential://{}/{scope}", name.to_ascii_lowercase()),
            provider_id: Some(scope.into()),
        };
        self.values
            .lock()
            .map_err(|_| AppError::Credential("credential store lock poisoned".into()))?
            .insert(reference.reference.clone(), value.to_string());
        Ok(reference)
    }

    fn read(&self, reference: &CredentialReference) -> Result<String, AppError> {
        self.values
            .lock()
            .map_err(|_| AppError::Credential("credential store lock poisoned".into()))?
            .get(&reference.reference)
            .cloned()
            .ok_or_else(|| AppError::Credential("credential reference is not available".into()))
    }

    fn delete(&self, reference: &CredentialReference) -> Result<(), AppError> {
        self.values
            .lock()
            .map_err(|_| AppError::Credential("credential store lock poisoned".into()))?
            .remove(&reference.reference);
        Ok(())
    }
}

#[derive(Debug, Clone, Copy, Default)]
pub struct OsCredentialStore;

#[cfg(all(
    feature = "os-keyring",
    any(target_os = "windows", target_os = "macos", target_os = "linux")
))]
impl CredentialStore for OsCredentialStore {
    fn save(&self, name: &str, value: &str) -> Result<CredentialReference, AppError> {
        validate_secret_input(name, value)?;
        let platform = Platform::current();
        let reference = CredentialReference {
            name: name.into(),
            provider: provider_name(platform).into(),
            reference: if name == MESHY_ENVIRONMENT_NAME {
                MESHY_STABLE_REFERENCE.into()
            } else {
                format!(
                    "credential://{}/{}",
                    name.to_ascii_lowercase(),
                    Uuid::new_v4()
                )
            },
            provider_id: None,
        };
        let entry = keyring::Entry::new(KEYRING_SERVICE, &reference.reference)
            .map_err(|error| AppError::Credential(format!("OS credential entry: {error}")))?;
        entry
            .set_password(value)
            .map_err(|error| AppError::Credential(format!("OS credential write: {error}")))?;
        Ok(reference)
    }

    fn save_scoped(
        &self,
        name: &str,
        scope: &str,
        value: &str,
    ) -> Result<CredentialReference, AppError> {
        validate_secret_input(name, value)?;
        validate_provider_scope(scope)?;
        let platform = Platform::current();
        let reference = CredentialReference {
            name: name.into(),
            provider: provider_name(platform).into(),
            reference: format!("credential://{}/{scope}", name.to_ascii_lowercase()),
            provider_id: Some(scope.into()),
        };
        let entry = keyring::Entry::new(KEYRING_SERVICE, &reference.reference)
            .map_err(|error| AppError::Credential(format!("OS credential entry: {error}")))?;
        entry
            .set_password(value)
            .map_err(|error| AppError::Credential(format!("OS credential write: {error}")))?;
        Ok(reference)
    }

    fn read(&self, reference: &CredentialReference) -> Result<String, AppError> {
        let entry = keyring::Entry::new(KEYRING_SERVICE, &reference.reference)
            .map_err(|error| AppError::Credential(format!("OS credential entry: {error}")))?;
        entry
            .get_password()
            .map_err(|error| AppError::Credential(format!("OS credential read: {error}")))
    }

    fn delete(&self, reference: &CredentialReference) -> Result<(), AppError> {
        let entry = keyring::Entry::new(KEYRING_SERVICE, &reference.reference)
            .map_err(|error| AppError::Credential(format!("OS credential entry: {error}")))?;
        entry
            .delete_credential()
            .map_err(|error| AppError::Credential(format!("OS credential delete: {error}")))
    }
}

#[cfg(not(all(
    feature = "os-keyring",
    any(target_os = "windows", target_os = "macos", target_os = "linux")
)))]
const OS_CREDENTIAL_STORE_UNAVAILABLE: &str = if cfg!(feature = "os-keyring") {
    "OS credential storage is supported only on Windows and macOS"
} else {
    "this build has no OS credential store; supply a CredentialStore"
};

#[cfg(not(all(
    feature = "os-keyring",
    any(target_os = "windows", target_os = "macos", target_os = "linux")
)))]
impl CredentialStore for OsCredentialStore {
    fn save(&self, _name: &str, _value: &str) -> Result<CredentialReference, AppError> {
        Err(AppError::UnsupportedPlatform(
            OS_CREDENTIAL_STORE_UNAVAILABLE.into(),
        ))
    }

    fn save_scoped(
        &self,
        _name: &str,
        _scope: &str,
        _value: &str,
    ) -> Result<CredentialReference, AppError> {
        Err(AppError::UnsupportedPlatform(
            OS_CREDENTIAL_STORE_UNAVAILABLE.into(),
        ))
    }

    fn read(&self, _reference: &CredentialReference) -> Result<String, AppError> {
        Err(AppError::UnsupportedPlatform(
            OS_CREDENTIAL_STORE_UNAVAILABLE.into(),
        ))
    }

    fn delete(&self, _reference: &CredentialReference) -> Result<(), AppError> {
        Err(AppError::UnsupportedPlatform(
            OS_CREDENTIAL_STORE_UNAVAILABLE.into(),
        ))
    }
}

pub fn provider_name(platform: Platform) -> &'static str {
    match platform {
        Platform::Windows => "windows_credential_manager",
        Platform::Macos => "macos_keychain",
        Platform::Linux => "linux_secret_service",
        Platform::Unsupported => "unsupported",
    }
}

pub fn validate_credential_reference(reference: &CredentialReference) -> Result<(), AppError> {
    if reference.name == MESHY_ENVIRONMENT_NAME {
        return validate_meshy_credential_reference(reference);
    }
    if reference.name == AI_PROVIDER_ENVIRONMENT_NAME {
        return validate_ai_provider_credential_reference(reference);
    }
    if reference.name == IMAGE_GENERATION_ENVIRONMENT_NAME {
        return validate_image_generation_credential_reference(reference);
    }
    Err(AppError::Credential(
        "credential reference is not a supported application credential".into(),
    ))
}

fn stable_meshy_reference() -> CredentialReference {
    CredentialReference {
        name: MESHY_ENVIRONMENT_NAME.into(),
        provider: provider_name(Platform::current()).into(),
        reference: MESHY_STABLE_REFERENCE.into(),
        provider_id: None,
    }
}

fn validate_meshy_credential_reference(reference: &CredentialReference) -> Result<(), AppError> {
    if reference.reference == MESHY_STABLE_REFERENCE
        && reference.provider == provider_name(Platform::current())
        && reference.provider_id.is_none()
    {
        return Ok(());
    }
    validate_opaque_reference(reference, "meshy_api_key", "Meshy")
}

pub fn discover_meshy_credential_reference<S: CredentialStore>(
    store: &S,
) -> Result<Option<CredentialReference>, AppError> {
    let stable = stable_meshy_reference();
    if mesh_key_status(store, Some(&stable)) == "present" {
        return Ok(Some(stable));
    }
    #[cfg(target_os = "windows")]
    {
        for reference in windows_legacy_meshy_references()? {
            if mesh_key_status(store, Some(&reference)) == "present" {
                return Ok(Some(reference));
            }
        }
    }
    Ok(None)
}

#[cfg(target_os = "windows")]
fn windows_legacy_meshy_references() -> Result<Vec<CredentialReference>, AppError> {
    use std::ffi::c_void;
    use windows_sys::Win32::Security::Credentials::{CredEnumerateW, CredFree, CREDENTIALW};

    let filter = "credential://meshy_api_key/*"
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect::<Vec<_>>();
    let mut count = 0_u32;
    let mut credentials: *mut *mut CREDENTIALW = std::ptr::null_mut();
    if unsafe { CredEnumerateW(filter.as_ptr(), 0, &mut count, &mut credentials) } == 0 {
        return Ok(Vec::new());
    }
    struct CredentialBuffer(*mut *mut CREDENTIALW);
    impl Drop for CredentialBuffer {
        fn drop(&mut self) {
            unsafe { CredFree(self.0.cast::<c_void>()) };
        }
    }
    let _buffer = CredentialBuffer(credentials);
    if credentials.is_null() || count > 1024 {
        return Ok(Vec::new());
    }
    let entries = unsafe { std::slice::from_raw_parts(credentials, count as usize) };
    let suffix = format!(".{KEYRING_SERVICE}");
    let mut matches = Vec::<(u64, CredentialReference)>::new();
    for entry in entries {
        let Some(credential) = (unsafe { entry.as_ref() }) else {
            continue;
        };
        if credential.TargetName.is_null() {
            continue;
        }
        let mut length = 0_usize;
        while length < 2048 && unsafe { *credential.TargetName.add(length) } != 0 {
            length += 1;
        }
        if length == 2048 {
            continue;
        }
        let target = String::from_utf16_lossy(unsafe {
            std::slice::from_raw_parts(credential.TargetName, length)
        });
        let Some(reference) = target.strip_suffix(&suffix) else {
            continue;
        };
        let candidate = CredentialReference {
            name: MESHY_ENVIRONMENT_NAME.into(),
            provider: provider_name(Platform::current()).into(),
            reference: reference.into(),
            provider_id: None,
        };
        if candidate.reference == MESHY_STABLE_REFERENCE
            || validate_meshy_credential_reference(&candidate).is_err()
        {
            continue;
        }
        let written = ((credential.LastWritten.dwHighDateTime as u64) << 32)
            | credential.LastWritten.dwLowDateTime as u64;
        matches.push((written, candidate));
    }
    matches.sort_by(|left, right| right.0.cmp(&left.0));
    Ok(matches
        .into_iter()
        .map(|(_, reference)| reference)
        .collect())
}

fn validate_opaque_reference(
    reference: &CredentialReference,
    namespace: &str,
    label: &str,
) -> Result<(), AppError> {
    let opaque_id = reference
        .reference
        .strip_prefix(&format!("credential://{namespace}/"));
    if reference.provider != provider_name(Platform::current())
        || opaque_id.is_none_or(|value| Uuid::parse_str(value).is_err())
        || reference.reference.len() > 512
        || reference.reference.chars().any(char::is_whitespace)
    {
        return Err(AppError::Credential(format!(
            "only an opaque {label} credential reference from this platform may be changed"
        )));
    }
    Ok(())
}

pub fn validate_ai_provider_credential_reference(
    reference: &CredentialReference,
) -> Result<(), AppError> {
    if reference.name != AI_PROVIDER_ENVIRONMENT_NAME {
        return Err(AppError::Credential(
            "AI provider credential has an unexpected environment name".into(),
        ));
    }
    let provider_id = reference
        .provider_id
        .as_deref()
        .ok_or_else(|| AppError::Credential("AI provider credential scope is missing".into()))?;
    validate_provider_scope(provider_id)?;
    let expected = format!("credential://ai_provider_api_key/{provider_id}");
    if reference.provider != provider_name(Platform::current())
        || reference.reference != expected
        || reference.reference.len() > 512
        || reference.reference.chars().any(char::is_whitespace)
    {
        return Err(AppError::Credential(
            "only a provider-scoped credential reference from this platform may be changed".into(),
        ));
    }
    Ok(())
}

fn validate_provider_scope(scope: &str) -> Result<(), AppError> {
    if scope.is_empty()
        || scope.len() > 64
        || scope.chars().any(|character| {
            !(character.is_ascii_lowercase()
                || character.is_ascii_digit()
                || matches!(character, '-' | '_'))
        })
    {
        return Err(AppError::Credential(
            "AI provider credential scope is invalid".into(),
        ));
    }
    Ok(())
}

pub fn validate_ai_provider_credential_for(
    reference: &CredentialReference,
    provider_id: &str,
) -> Result<(), AppError> {
    validate_ai_provider_credential_reference(reference)?;
    if reference.provider_id.as_deref() != Some(provider_id) {
        return Err(AppError::Credential(
            "AI provider credential is scoped to a different provider; reconnect the selected provider".into(),
        ));
    }
    Ok(())
}

pub fn image_generation_credential_scope(provider: &str, field: &str) -> Result<String, AppError> {
    validate_provider_scope(provider)?;
    validate_provider_scope(field)?;
    let scope = format!("{provider}_{field}");
    validate_provider_scope(&scope)?;
    Ok(scope)
}

pub fn image_generation_credential_reference(
    provider: &str,
    field: &str,
) -> Result<CredentialReference, AppError> {
    let scope = image_generation_credential_scope(provider, field)?;
    Ok(CredentialReference {
        name: IMAGE_GENERATION_ENVIRONMENT_NAME.into(),
        provider: provider_name(Platform::current()).into(),
        reference: format!("credential://image_generation_api_key/{scope}"),
        provider_id: Some(scope),
    })
}

pub fn validate_image_generation_credential_reference(
    reference: &CredentialReference,
) -> Result<(), AppError> {
    if reference.name != IMAGE_GENERATION_ENVIRONMENT_NAME {
        return Err(AppError::Credential(
            "image provider credential has an unexpected environment name".into(),
        ));
    }
    let scope = reference
        .provider_id
        .as_deref()
        .ok_or_else(|| AppError::Credential("image provider credential scope is missing".into()))?;
    validate_provider_scope(scope)?;
    if reference.provider != provider_name(Platform::current())
        || reference.reference != format!("credential://image_generation_api_key/{scope}")
        || reference.reference.len() > 512
        || reference.reference.chars().any(char::is_whitespace)
    {
        return Err(AppError::Credential(
            "only an image-provider credential from this computer may be changed".into(),
        ));
    }
    Ok(())
}

pub fn validate_image_generation_credential_for(
    reference: &CredentialReference,
    provider: &str,
    field: &str,
) -> Result<(), AppError> {
    validate_image_generation_credential_reference(reference)?;
    let expected = image_generation_credential_scope(provider, field)?;
    if reference.provider_id.as_deref() != Some(expected.as_str()) {
        return Err(AppError::Credential(
            "image provider credential is scoped to a different provider field".into(),
        ));
    }
    Ok(())
}

pub fn save_image_generation_key<S: CredentialStore>(
    store: &S,
    provider: &str,
    field: &str,
    value: &str,
) -> Result<CredentialReference, AppError> {
    let scope = image_generation_credential_scope(provider, field)?;
    let reference = store.save_scoped(IMAGE_GENERATION_ENVIRONMENT_NAME, &scope, value)?;
    validate_image_generation_credential_for(&reference, provider, field)?;
    Ok(reference)
}

/// Copy an image key stored under one provider field to another, then remove
/// the original. Used when an older image provider moves into hoi4-imagegen:
/// the value is read and written inside the credential store and never leaves
/// this function. `None` when nothing is stored under the source field. The
/// original is removed only after the copy is verified, and a failed removal
/// leaves a harmless extra entry, never a missing one.
pub fn move_image_generation_key<S: CredentialStore>(
    store: &S,
    from_provider: &str,
    from_field: &str,
    to_provider: &str,
    to_field: &str,
) -> Result<Option<CredentialReference>, AppError> {
    let source = image_generation_credential_reference(from_provider, from_field)?;
    validate_image_generation_credential_for(&source, from_provider, from_field)?;
    let Ok(value) = store.read(&source) else {
        return Ok(None);
    };
    if value.trim().is_empty() {
        return Ok(None);
    }
    let target = save_image_generation_key(store, to_provider, to_field, &value)?;
    if store.read(&target).ok().as_deref() != Some(value.as_str()) {
        return Err(AppError::Credential(
            "the moved image credential could not be verified".into(),
        ));
    }
    if source.reference != target.reference {
        let _ = store.delete(&source);
    }
    Ok(Some(target))
}

pub fn validate_secret_input(name: &str, value: &str) -> Result<(), AppError> {
    validate_env_name(name)?;
    if value.trim().is_empty() {
        return Err(AppError::Credential("credential cannot be empty".into()));
    }
    if value.len() > MAX_SECRET_INPUT_BYTES {
        return Err(AppError::Credential(
            "credential exceeds the bounded input size".into(),
        ));
    }
    if value.chars().any(char::is_control) {
        return Err(AppError::Credential(
            "credential contains a control character".into(),
        ));
    }
    if name == MESHY_ENVIRONMENT_NAME && value.trim() == "msy_your_actual_key_here" {
        return Err(AppError::Credential(
            "placeholder Meshy key is not accepted".into(),
        ));
    }
    Ok(())
}

pub fn save_meshy_key<S: CredentialStore>(
    store: &S,
    value: &str,
) -> Result<CredentialReference, AppError> {
    store.save(MESHY_ENVIRONMENT_NAME, value)
}

pub fn save_ai_provider_key<S: CredentialStore>(
    store: &S,
    provider_id: &str,
    value: &str,
) -> Result<CredentialReference, AppError> {
    validate_provider_scope(provider_id)?;
    let reference = store.save_scoped(AI_PROVIDER_ENVIRONMENT_NAME, provider_id, value)?;
    validate_ai_provider_credential_for(&reference, provider_id)?;
    Ok(reference)
}

pub struct ScopedSecretEnvironment {
    values: BTreeMap<String, String>,
    known_secrets: Vec<String>,
}

impl ScopedSecretEnvironment {
    pub fn from_credential<S: CredentialStore>(
        store: &S,
        reference: &CredentialReference,
        environment_name: &str,
    ) -> Result<Self, AppError> {
        if environment_name != MESHY_ENVIRONMENT_NAME {
            return Err(AppError::Credential(
                "only the Meshy credential may be injected by this application".into(),
            ));
        }
        validate_credential_reference(reference)?;
        validate_env_name(environment_name)?;
        let value = store.read(reference)?;
        if value.trim().is_empty() {
            return Err(AppError::Credential(
                "credential store returned an empty value".into(),
            ));
        }
        Ok(Self {
            values: BTreeMap::from([(environment_name.to_string(), value.clone())]),
            known_secrets: vec![value],
        })
    }

    /// The variables hoi4-imagegen reads, each from an image-provider
    /// credential saved on this computer. Only the names in `allowed` are
    /// accepted, so a manifest can never name another variable.
    pub fn from_image_credentials<S: CredentialStore>(
        store: &S,
        entries: &[(CredentialReference, String)],
        allowed: impl Fn(&str) -> bool,
    ) -> Result<Self, AppError> {
        let mut values = BTreeMap::new();
        let mut known_secrets = Vec::new();
        for (reference, environment_name) in entries {
            if !allowed(environment_name.as_str()) {
                return Err(AppError::Credential(
                    "that variable may not be passed to the image server".into(),
                ));
            }
            validate_env_name(environment_name)?;
            validate_image_generation_credential_reference(reference)?;
            let value = store.read(reference)?;
            if value.trim().is_empty() {
                return Err(AppError::Credential(
                    "credential store returned an empty value".into(),
                ));
            }
            known_secrets.push(value.clone());
            values.insert(environment_name.clone(), value);
        }
        Ok(Self {
            values,
            known_secrets,
        })
    }

    pub fn variable_names(&self) -> Vec<String> {
        self.values.keys().cloned().collect()
    }

    pub(crate) fn values(&self) -> &BTreeMap<String, String> {
        &self.values
    }

    pub fn redact(&self, output: &str) -> String {
        redact_secrets(output, &self.known_secrets)
    }
}

impl Drop for ScopedSecretEnvironment {
    fn drop(&mut self) {
        for value in self.values.values_mut() {
            value.clear();
        }
        self.known_secrets.clear();
    }
}

pub fn mesh_key_status<S: CredentialStore>(
    store: &S,
    reference: Option<&CredentialReference>,
) -> String {
    let Some(reference) = reference else {
        return "missing".into();
    };
    match store.read(reference) {
        Ok(value) if !value.trim().is_empty() => "present".into(),
        _ => "missing".into(),
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn the_credential_store_service_is_the_one_hoi4_imagegen_reads() {
        // hoi4-imagegen's keyenv::SETUP_SERVICE. Renaming it cuts every agent off
        // from the image keys saved in Setup.
        assert_eq!(super::KEYRING_SERVICE, "com.hoops-mccann-dev.hoi4-mod-setup");
    }

    #[test]
    fn a_shared_store_is_a_store() {
        let store: std::sync::Arc<dyn CredentialStore + Send + Sync> =
            std::sync::Arc::new(MemoryCredentialStore::default());
        let reference = store
            .save_scoped(AI_PROVIDER_ENVIRONMENT_NAME, "claude", "sk-fixture")
            .unwrap();
        assert_eq!(store.read(&reference).unwrap(), "sk-fixture");
        store.delete(&reference).unwrap();
        assert!(store.read(&reference).is_err());
    }

    #[test]
    fn the_denied_store_holds_and_refuses_everything() {
        let store = DeniedCredentialStore;
        assert!(store.save("NAME", "value").is_err());
        assert!(store
            .save_scoped(AI_PROVIDER_ENVIRONMENT_NAME, "claude", "value")
            .is_err());
        let reference = stable_meshy_reference();
        assert!(store.read(&reference).is_err());
        assert!(store.delete(&reference).is_err());
    }

    #[cfg(not(feature = "os-keyring"))]
    #[test]
    fn without_the_os_keyring_feature_the_os_store_refuses_every_request() {
        let reference = stable_meshy_reference();
        assert!(OsCredentialStore.save("NAME", "value").is_err());
        assert!(OsCredentialStore.read(&reference).is_err());
        assert!(OsCredentialStore.delete(&reference).is_err());
    }

    #[cfg(target_os = "linux")]
    #[test]
    #[ignore = "requires an isolated desktop Secret Service session"]
    fn linux_secret_service_round_trip_keeps_only_an_opaque_reference() {
        let scope = format!("linux_test_{}", Uuid::new_v4());
        let store = OsCredentialStore;
        let value = "synthetic-linux-vault-test-value";
        let reference = store
            .save_scoped(IMAGE_GENERATION_ENVIRONMENT_NAME, &scope, value)
            .unwrap();
        let result = store.read(&reference);
        let source_adapter = std::env::var_os("HOI4_TEST_IMAGE_VAULT_ADAPTER").map(|path| {
            // The synthetic value remains inside this isolated opt-in test;
            // the source adapter never prints it or starts a provider request.
            std::process::Command::new("/usr/bin/python3").args(["-I", "-c", "import runpy,sys; m=runpy.run_path(sys.argv[1]); sys.exit(0 if m['read_credential'](sys.argv[2]) == 'synthetic-linux-vault-test-value' else 1)"])
                .arg(path).arg(&reference.reference).stdin(std::process::Stdio::null()).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).status()
        });
        store.delete(&reference).unwrap();
        assert_eq!(result.unwrap(), value);
        assert_eq!(reference.provider, "linux_secret_service");
        assert!(!serde_json::to_string(&reference).unwrap().contains(value));
        assert!(store.read(&reference).is_err());
        if let Some(status) = source_adapter {
            assert!(
                status.unwrap().success(),
                "the source Python adapter could not read the same opaque vault reference"
            );
        }
    }
    use super::*;

    #[test]
    fn memory_store_returns_only_an_opaque_reference() {
        let store = MemoryCredentialStore::default();
        let reference = save_meshy_key(&store, "mesh_key_test_value").unwrap();
        assert!(reference
            .reference
            .starts_with("credential://meshy_api_key/"));
        assert!(!serde_json::to_string(&reference)
            .unwrap()
            .contains("test_value"));
        assert_eq!(mesh_key_status(&store, Some(&reference)), "present");
    }

    #[test]
    fn stored_meshy_key_is_rediscovered_without_rewriting_it() {
        let store = MemoryCredentialStore::default();
        let saved = save_meshy_key(&store, "mesh_key_existing_value").unwrap();

        let discovered = discover_meshy_credential_reference(&store)
            .unwrap()
            .expect("stored Meshy key should be found");

        assert_eq!(discovered.reference, saved.reference);
        assert_eq!(store.read(&discovered).unwrap(), "mesh_key_existing_value");
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn windows_meshy_discovery_is_read_only_and_bounded() {
        let _ = discover_meshy_credential_reference(&OsCredentialStore).unwrap();
    }

    #[test]
    fn secret_environment_exposes_names_and_redacts_output() {
        let store = MemoryCredentialStore::default();
        let reference = save_meshy_key(&store, "mesh_key_secret_value").unwrap();
        let environment =
            ScopedSecretEnvironment::from_credential(&store, &reference, MESHY_ENVIRONMENT_NAME)
                .unwrap();
        assert_eq!(environment.variable_names(), vec![MESHY_ENVIRONMENT_NAME]);
        assert!(!environment
            .redact("key=mesh_key_secret_value")
            .contains("secret_value"));
    }

    #[test]
    fn credential_deletion_accepts_only_generated_meshy_references() {
        let store = MemoryCredentialStore::default();
        let reference = save_meshy_key(&store, "mesh_key_delete_test").unwrap();
        validate_credential_reference(&reference).unwrap();
        let mut invalid = reference.clone();
        invalid.reference = "credential://meshy_api_key/not-a-uuid".into();
        assert!(validate_credential_reference(&invalid).is_err());
        let mut wrong_name = reference;
        wrong_name.name = "OTHER_SECRET".into();
        assert!(validate_credential_reference(&wrong_name).is_err());
    }

    #[test]
    fn provider_credential_scope_cannot_be_reused_for_another_provider() {
        let store = MemoryCredentialStore::default();
        let reference = save_ai_provider_key(&store, "claude", "provider_secret").unwrap();
        assert_eq!(reference.provider_id.as_deref(), Some("claude"));
        validate_ai_provider_credential_for(&reference, "claude").unwrap();
        assert!(validate_ai_provider_credential_for(&reference, "deepseek").is_err());
        assert!(!serde_json::to_string(&reference)
            .unwrap()
            .contains("provider_secret"));
    }

    #[test]
    fn provider_credential_reference_can_be_reconstructed_after_restart() {
        let store = MemoryCredentialStore::default();
        let saved = save_ai_provider_key(&store, "claude", "provider_secret").unwrap();
        let reconstructed = CredentialReference {
            name: AI_PROVIDER_ENVIRONMENT_NAME.into(),
            provider: provider_name(Platform::current()).into(),
            reference: "credential://ai_provider_api_key/claude".into(),
            provider_id: Some("claude".into()),
        };
        assert_eq!(saved.reference, reconstructed.reference);
        validate_ai_provider_credential_for(&reconstructed, "claude").unwrap();
        assert_eq!(store.read(&reconstructed).unwrap(), "provider_secret");
    }

    #[test]
    fn image_generation_credentials_are_provider_field_scoped_and_keep_values_out_of_references() {
        let store = MemoryCredentialStore::default();
        let secret = "image-provider-secret-value";
        let reference = save_image_generation_key(&store, "openai_api", "api_key", secret).unwrap();
        validate_image_generation_credential_for(&reference, "openai_api", "api_key").unwrap();
        assert_eq!(reference.name, IMAGE_GENERATION_ENVIRONMENT_NAME);
        assert_eq!(
            reference.reference,
            "credential://image_generation_api_key/openai_api_api_key"
        );
        assert_eq!(store.read(&reference).unwrap(), secret);
        assert!(!serde_json::to_string(&reference).unwrap().contains(secret));
        assert!(
            validate_image_generation_credential_for(&reference, "gemini_api", "api_key").is_err()
        );
        assert!(
            validate_image_generation_credential_for(&reference, "openai_api", "service_key")
                .is_err()
        );
    }

    #[test]
    fn an_older_image_key_moves_into_hoi4_imagegen_without_leaving_the_store() {
        let store = MemoryCredentialStore::default();
        let secret = "moved-image-secret-value";
        let old = save_image_generation_key(&store, "openai_api", "api_key", secret).unwrap();
        let moved = move_image_generation_key(
            &store,
            "openai_api",
            "api_key",
            "hoi4_imagegen",
            "openai_api_key",
        )
        .unwrap()
        .expect("a stored key moves");
        assert_eq!(
            moved.reference,
            "credential://image_generation_api_key/hoi4_imagegen_openai_api_key"
        );
        assert_eq!(store.read(&moved).unwrap(), secret);
        assert!(store.read(&old).is_err(), "the original is removed");
        assert!(!serde_json::to_string(&moved).unwrap().contains(secret));
        // Nothing stored means nothing moves, and nothing is invented.
        assert!(move_image_generation_key(
            &store,
            "gemini_api",
            "api_key",
            "hoi4_imagegen",
            "gemini_api_key"
        )
        .unwrap()
        .is_none());
    }

    #[test]
    fn secret_input_rejects_control_characters_and_oversized_values() {
        assert!(validate_secret_input(MESHY_ENVIRONMENT_NAME, "key\nvalue").is_err());
        assert!(validate_secret_input(
            MESHY_ENVIRONMENT_NAME,
            &"x".repeat(MAX_SECRET_INPUT_BYTES + 1)
        )
        .is_err());
    }
}
