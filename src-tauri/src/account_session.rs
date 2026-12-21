//! The HOI4 account session token, kept in the OS key store.
//!
//! The React side asks for three things only: store, read and clear a small
//! named value. The names are fixed here, so the page can never read another
//! secret through these commands.

#[cfg(feature = "os-keyring")]
const KEYRING_SERVICE: &str = "com.hoops-mccann-dev.hoi4-mod-setup";
const MAX_VALUE_BYTES: usize = 4096;

/// The only values the account screens keep in the key store.
const ALLOWED_NAMES: [&str; 2] = ["session", "server_url"];

fn checked_name(name: &str) -> Result<String, String> {
    if ALLOWED_NAMES.contains(&name) {
        Ok(format!("account://{name}"))
    } else {
        Err("That account value is not available.".into())
    }
}

#[cfg(feature = "os-keyring")]
fn entry(name: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new(KEYRING_SERVICE, &checked_name(name)?)
        .map_err(|error| format!("The system key store is not available: {error}"))
}

#[cfg(feature = "os-keyring")]
#[tauri::command(async)]
pub fn account_secret_store(name: String, value: String) -> Result<bool, String> {
    if value.is_empty() || value.len() > MAX_VALUE_BYTES {
        return Err("That account value has the wrong size.".into());
    }
    entry(&name)?
        .set_password(&value)
        .map_err(|error| format!("The system key store refused the value: {error}"))?;
    Ok(true)
}

#[cfg(feature = "os-keyring")]
#[tauri::command(async)]
pub fn account_secret_read(name: String) -> Result<Option<String>, String> {
    match entry(&name)?.get_password() {
        Ok(value) => Ok(Some(value)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(error) => Err(format!("The system key store could not be read: {error}")),
    }
}

#[cfg(feature = "os-keyring")]
#[tauri::command(async)]
pub fn account_secret_clear(name: String) -> Result<bool, String> {
    match entry(&name)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(true),
        Err(error) => Err(format!(
            "The system key store could not be cleared: {error}"
        )),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_two_account_values_are_reachable() {
        assert_eq!(checked_name("session").unwrap(), "account://session");
        assert!(checked_name("server_url").is_ok());
        assert!(checked_name("credential://meshy_api_key/default").is_err());
        assert!(checked_name("").is_err());
    }
}
