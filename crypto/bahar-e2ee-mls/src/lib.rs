use openmls::{
    credentials::{BasicCredential, CredentialWithKey},
    framing::{MlsMessageBodyIn, MlsMessageIn, ProcessedMessageContent},
    group::{GroupId, MlsGroup, MlsGroupJoinConfig, StagedWelcome},
    key_packages::{KeyPackage as OpenMlsKeyPackage, KeyPackageIn},
    prelude::{ProtocolVersion, SignatureScheme},
    treesync::RatchetTreeIn,
};
use openmls_basic_credential::SignatureKeyPair;
use openmls_rust_crypto::OpenMlsRustCrypto;
use openmls_traits::{signatures::Signer, OpenMlsProvider};
use tls_codec::{DeserializeBytes, Serialize};
use wasm_bindgen::prelude::*;
use zeroize::Zeroize;

const CIPHERSUITE: openmls_traits::types::Ciphersuite =
    openmls_traits::types::Ciphersuite::MLS_128_DHKEMX25519_AES128GCM_SHA256_Ed25519;
const MAX_STORAGE_BYTES: usize = 64 * 1024 * 1024;
const MAX_STORAGE_ENTRIES: usize = 200_000;

#[wasm_bindgen]
pub struct Provider(OpenMlsRustCrypto);

impl Default for Provider {
    fn default() -> Self {
        Self(OpenMlsRustCrypto::default())
    }
}

#[wasm_bindgen]
impl Provider {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Provider {
        Provider::default()
    }

    #[wasm_bindgen(js_name = fromStorage)]
    pub fn from_storage(bytes: &[u8]) -> Result<Provider, JsError> {
        let entries = parse_storage_snapshot(bytes).map_err(JsError::new)?;
        let provider = Provider::default();
        let mut values = provider.0.storage().values.write()
            .map_err(|_| JsError::new("MLS storage lock is unavailable."))?;
        for (key, value) in entries {
            values.insert(key, value);
        }
        drop(values);
        Ok(provider)
    }

    /// Export private MLS storage. The caller MUST encrypt this byte array
    /// before writing it to IndexedDB and zero the JS buffer after use.
    #[wasm_bindgen(js_name = exportStorage)]
    pub fn export_storage(&self) -> Result<Vec<u8>, JsError> {
        let values = self.0.storage().values.read()
            .map_err(|_| JsError::new("MLS storage lock is unavailable."))?;
        if values.len() > MAX_STORAGE_ENTRIES {
            return Err(JsError::new("MLS storage has too many records."));
        }

        let mut entries: Vec<_> = values.iter().collect();
        entries.sort_by(|a, b| a.0.cmp(b.0));
        let mut output = Vec::new();
        output.extend_from_slice(&(entries.len() as u64).to_be_bytes());
        for (key, value) in entries {
            output.extend_from_slice(&(key.len() as u64).to_be_bytes());
            output.extend_from_slice(&(value.len() as u64).to_be_bytes());
            output.extend_from_slice(key);
            output.extend_from_slice(value);
            if output.len() > MAX_STORAGE_BYTES {
                output.zeroize();
                return Err(JsError::new("MLS storage snapshot exceeds the permitted size."));
            }
        }
        Ok(output)
    }
}

fn encode_hex(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut output = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        output.push(HEX[(byte >> 4) as usize] as char);
        output.push(HEX[(byte & 0x0f) as usize] as char);
    }
    output
}

fn parse_storage_snapshot(bytes: &[u8]) -> Result<Vec<(Vec<u8>, Vec<u8>)>, &'static str> {
    if bytes.len() > MAX_STORAGE_BYTES {
        return Err("MLS local state exceeds the permitted size.");
    }
    let mut cursor = 0usize;
    let count = read_u64(bytes, &mut cursor)? as usize;
    if count > MAX_STORAGE_ENTRIES {
        return Err("MLS local state has too many records.");
    }

    let mut entries = Vec::with_capacity(count);
    let mut seen = std::collections::HashSet::with_capacity(count);
    for _ in 0..count {
        let key_len = read_u64(bytes, &mut cursor)? as usize;
        let value_len = read_u64(bytes, &mut cursor)? as usize;
        if key_len == 0 || key_len > 4096 || value_len > MAX_STORAGE_BYTES {
            return Err("MLS local state record has an invalid size.");
        }
        let key = read_bytes(bytes, &mut cursor, key_len)?;
        let value = read_bytes(bytes, &mut cursor, value_len)?;
        if !seen.insert(key.clone()) {
            return Err("MLS local state contains duplicate records.");
        }
        entries.push((key, value));
    }
    if cursor != bytes.len() {
        return Err("MLS local state contains trailing bytes.");
    }
    Ok(entries)
}

fn read_u64(bytes: &[u8], cursor: &mut usize) -> Result<u64, &'static str> {
    let end = cursor.checked_add(8).ok_or("Invalid MLS storage offset.")?;
    let slice = bytes.get(*cursor..end).ok_or("Truncated MLS storage snapshot.")?;
    let mut raw = [0u8; 8];
    raw.copy_from_slice(slice);
    *cursor = end;
    Ok(u64::from_be_bytes(raw))
}

fn read_bytes(bytes: &[u8], cursor: &mut usize, length: usize) -> Result<Vec<u8>, &'static str> {
    let end = cursor.checked_add(length).ok_or("Invalid MLS storage offset.")?;
    let value = bytes.get(*cursor..end).ok_or("Truncated MLS storage record.")?.to_vec();
    *cursor = end;
    Ok(value)
}

#[wasm_bindgen]
pub struct Identity {
    credential: CredentialWithKey,
    key_pair: SignatureKeyPair,
    identity: String,
}

#[wasm_bindgen]
impl Identity {
    #[wasm_bindgen(constructor)]
    pub fn new(provider: &Provider, identity: &str) -> Result<Identity, JsError> {
        if identity.is_empty() || identity.len() > 256 {
            return Err(JsError::new("MLS identity must contain 1 to 256 UTF-8 bytes."));
        }
        let key_pair = SignatureKeyPair::new(SignatureScheme::ED25519)
            .map_err(|_| JsError::new("Could not generate the MLS signing key."))?;
        key_pair.store(provider.0.storage())
            .map_err(|_| JsError::new("Could not persist the MLS signing key."))?;
        let credential = CredentialWithKey {
            credential: BasicCredential::new(identity.as_bytes().to_vec()).into(),
            signature_key: key_pair.public().into(),
        };
        Ok(Identity { credential, key_pair, identity: identity.to_owned() })
    }

    #[wasm_bindgen(js_name = load)]
    pub fn load(provider: &Provider, identity: &str, public_key: &[u8]) -> Result<Identity, JsError> {
        if identity.is_empty() || identity.len() > 256 || public_key.len() != 32 {
            return Err(JsError::new("MLS identity or public key is invalid."));
        }
        let key_pair = SignatureKeyPair::read(provider.0.storage(), public_key, SignatureScheme::ED25519)
            .ok_or_else(|| JsError::new("The local MLS signing key is missing."))?;
        let credential = CredentialWithKey {
            credential: BasicCredential::new(identity.as_bytes().to_vec()).into(),
            signature_key: public_key.into(),
        };
        Ok(Identity { credential, key_pair, identity: identity.to_owned() })
    }

    #[wasm_bindgen(js_name = publicKey)]
    pub fn public_key(&self) -> Vec<u8> {
        self.key_pair.to_public_vec()
    }

    #[wasm_bindgen(js_name = signProof)]
    pub fn sign_proof(&self, payload: &[u8]) -> Result<Vec<u8>, JsError> {
        if payload.is_empty() || payload.len() > 1024 {
            return Err(JsError::new("Device proof payload has an invalid size."));
        }
        self.key_pair.sign(payload)
            .map_err(|_| JsError::new("Could not sign the device proof with the local MLS identity."))
    }

    #[wasm_bindgen(getter)]
    pub fn identity(&self) -> String {
        self.identity.clone()
    }

    #[wasm_bindgen(js_name = createKeyPackage)]
    pub fn create_key_package(&self, provider: &Provider) -> Result<KeyPackage, JsError> {
        let bundle = OpenMlsKeyPackage::builder()
            .build(CIPHERSUITE, &provider.0, &self.key_pair, self.credential.clone())
            .map_err(|_| JsError::new("Could not create an MLS KeyPackage."))?;
        Ok(KeyPackage(bundle.key_package().clone()))
    }
}

#[wasm_bindgen]
pub struct KeyPackage(OpenMlsKeyPackage);

#[wasm_bindgen]
impl KeyPackage {
    #[wasm_bindgen(js_name = toBytes)]
    pub fn to_bytes(&self) -> Result<Vec<u8>, JsError> {
        self.0.tls_serialize_detached().map_err(|_| JsError::new("Could not serialize MLS KeyPackage."))
    }

    #[wasm_bindgen(js_name = credentialIdentity)]
    pub fn credential_identity(&self) -> Result<String, JsError> {
        let credential = BasicCredential::try_from(self.0.leaf_node().credential().clone())
            .map_err(|_| JsError::new("Unsupported MLS credential type."))?;
        String::from_utf8(credential.identity().to_vec())
            .map_err(|_| JsError::new("MLS credential identity is not valid UTF-8."))
    }

    #[wasm_bindgen(js_name = signaturePublicKey)]
    pub fn signature_public_key(&self) -> Vec<u8> {
        self.0.leaf_node().signature_key().as_slice().to_vec()
    }

    #[wasm_bindgen(js_name = fromBytes)]
    pub fn from_bytes(provider: &Provider, bytes: &[u8]) -> Result<KeyPackage, JsError> {
        let parsed = KeyPackageIn::tls_deserialize_exact_bytes(bytes)
            .map_err(|_| JsError::new("MLS KeyPackage encoding is invalid."))?;
        let validated = parsed.validate(provider.0.crypto(), ProtocolVersion::Mls10)
            .map_err(|_| JsError::new("MLS KeyPackage signature or lifetime is invalid."))?;
        Ok(KeyPackage(validated))
    }
}

#[wasm_bindgen]
pub struct AddResult {
    commit: Vec<u8>,
    welcome: Vec<u8>,
}

#[wasm_bindgen]
impl AddResult {
    #[wasm_bindgen(getter)]
    pub fn commit(&self) -> Vec<u8> { self.commit.clone() }
    #[wasm_bindgen(getter)]
    pub fn welcome(&self) -> Vec<u8> { self.welcome.clone() }
}

#[wasm_bindgen]
pub struct Group {
    inner: MlsGroup,
}

#[wasm_bindgen]
impl Group {
    #[wasm_bindgen(js_name = createNew)]
    pub fn create_new(provider: &Provider, founder: &Identity, group_id: &[u8]) -> Result<Group, JsError> {
        if group_id.len() != 32 {
            return Err(JsError::new("MLS group ID must be exactly 32 random bytes."));
        }
        let inner = MlsGroup::builder()
            .ciphersuite(CIPHERSUITE)
            .with_group_id(GroupId::from_slice(group_id))
            .use_ratchet_tree_extension(true)
            .build(&provider.0, &founder.key_pair, founder.credential.clone())
            .map_err(|_| JsError::new("Could not create the MLS group."))?;
        Ok(Group { inner })
    }

    #[wasm_bindgen(js_name = load)]
    pub fn load(provider: &Provider, group_id: &[u8]) -> Result<Group, JsError> {
        if group_id.len() != 32 {
            return Err(JsError::new("MLS group ID must be exactly 32 bytes."));
        }
        let inner = MlsGroup::load(provider.0.storage(), &GroupId::from_slice(group_id))
            .map_err(|_| JsError::new("Could not read the local MLS group state."))?
            .ok_or_else(|| JsError::new("The local MLS group state does not exist."))?;
        Ok(Group { inner })
    }

    #[wasm_bindgen(js_name = join)]
    pub fn join(provider: &Provider, welcome_bytes: &[u8], ratchet_tree_bytes: &[u8]) -> Result<Group, JsError> {
        let welcome_message = MlsMessageIn::tls_deserialize_exact_bytes(welcome_bytes)
            .map_err(|_| JsError::new("MLS Welcome message encoding is invalid."))?;
        let welcome = match welcome_message.extract() {
            MlsMessageBodyIn::Welcome(value) => value,
            _ => return Err(JsError::new("Expected an MLS Welcome message.")),
        };
        let ratchet_tree = RatchetTreeIn::tls_deserialize_exact_bytes(ratchet_tree_bytes)
            .map_err(|_| JsError::new("MLS ratchet tree encoding is invalid."))?;
        let config = MlsGroupJoinConfig::builder()
            .use_ratchet_tree_extension(true)
            .build();
        let staged = StagedWelcome::new_from_welcome(&provider.0, &config, welcome, Some(ratchet_tree))
            .map_err(|_| JsError::new("MLS Welcome validation failed."))?;
        let inner = staged.into_group(&provider.0)
            .map_err(|_| JsError::new("Could not join the MLS group."))?;
        Ok(Group { inner })
    }

    #[wasm_bindgen(js_name = exportRatchetTree)]
    pub fn export_ratchet_tree(&self) -> Result<Vec<u8>, JsError> {
        self.inner.export_ratchet_tree().tls_serialize_detached()
            .map_err(|_| JsError::new("Could not serialize MLS ratchet tree."))
    }

    #[wasm_bindgen(js_name = addMember)]
    pub fn add_member(&mut self, provider: &mut Provider, sender: &Identity, key_package: &KeyPackage) -> Result<AddResult, JsError> {
        self.inner.propose_add_member(&provider.0, &sender.key_pair, &key_package.0)
            .map_err(|_| JsError::new("Could not propose the MLS member addition."))?;
        let (commit_message, welcome_message, _) = self.inner
            .commit_to_pending_proposals(&provider.0, &sender.key_pair)
            .map_err(|_| JsError::new("Could not commit the MLS member addition."))?;
        let welcome_message = welcome_message.ok_or_else(|| JsError::new("MLS did not produce a Welcome message."))?;
        let commit = commit_message.tls_serialize_detached()
            .map_err(|_| JsError::new("Could not serialize MLS commit."))?;
        let welcome = welcome_message.tls_serialize_detached()
            .map_err(|_| JsError::new("Could not serialize MLS Welcome."))?;
        self.inner.merge_pending_commit(&mut provider.0)
            .map_err(|_| JsError::new("Could not merge the pending MLS commit."))?;
        Ok(AddResult { commit, welcome })
    }

    #[wasm_bindgen(js_name = createMessage)]
    pub fn create_message(&mut self, provider: &Provider, sender: &Identity, plaintext: &[u8]) -> Result<Vec<u8>, JsError> {
        if plaintext.is_empty() || plaintext.len() > 64 * 1024 {
            return Err(JsError::new("MLS message size must be between 1 byte and 64 KiB."));
        }
        let message = self.inner.create_message(&provider.0, &sender.key_pair, plaintext)
            .map_err(|_| JsError::new("Could not encrypt the MLS application message."))?;
        message.tls_serialize_detached().map_err(|_| JsError::new("Could not serialize encrypted MLS message."))
    }

    #[wasm_bindgen(js_name = processMessage)]
    pub fn process_message(&mut self, provider: &mut Provider, bytes: &[u8]) -> Result<Option<Vec<u8>>, JsError> {
        let incoming = MlsMessageIn::tls_deserialize_exact_bytes(bytes)
            .map_err(|_| JsError::new("Incoming MLS message encoding is invalid."))?;
        let processed = match incoming.extract() {
            MlsMessageBodyIn::PublicMessage(message) => self.inner.process_message(&provider.0, message),
            MlsMessageBodyIn::PrivateMessage(message) => self.inner.process_message(&provider.0, message),
            _ => return Err(JsError::new("Unsupported MLS wire message type.")),
        }.map_err(|_| JsError::new("MLS message authentication or processing failed."))?;

        match processed.into_content() {
            ProcessedMessageContent::ApplicationMessage(message) => Ok(Some(message.into_bytes())),
            ProcessedMessageContent::ProposalMessage(proposal)
            | ProcessedMessageContent::ExternalJoinProposalMessage(proposal) => {
                self.inner.store_pending_proposal(provider.0.storage(), *proposal)
                    .map_err(|_| JsError::new("Could not store the MLS proposal."))?;
                Ok(None)
            }
            ProcessedMessageContent::StagedCommitMessage(commit) => {
                self.inner.merge_staged_commit(&mut provider.0, *commit)
                    .map_err(|_| JsError::new("Could not merge the incoming MLS commit."))?;
                Ok(None)
            }
            ProcessedMessageContent::OwnPendingCommit => {
                self.inner.merge_pending_commit(&mut provider.0)
                    .map_err(|_| JsError::new("Could not merge the local MLS commit."))?;
                Ok(None)
            }
            ProcessedMessageContent::OwnPrivateMessage => Ok(None),
        }
    }

    #[wasm_bindgen(getter)]
    pub fn epoch(&self) -> f64 {
        self.inner.epoch().as_u64() as f64
    }

    #[wasm_bindgen(js_name = membersJson)]
    pub fn members_json(&self) -> Result<String, JsError> {
        let members: Result<Vec<serde_json::Value>, JsError> = self.inner.members().map(|member| {
            let credential = BasicCredential::try_from(member.credential)
                .map_err(|_| JsError::new("Unsupported MLS member credential type."))?;
            let identity = String::from_utf8(credential.identity().to_vec())
                .map_err(|_| JsError::new("MLS member identity is not valid UTF-8."))?;
            Ok(serde_json::json!({
                "identity": identity,
                "signaturePublicKey": encode_hex(&member.signature_key),
            }))
        }).collect();
        serde_json::to_string(&members?)
            .map_err(|_| JsError::new("Could not serialize MLS member identities."))
    }

    #[wasm_bindgen(js_name = groupId)]
    pub fn group_id(&self) -> Vec<u8> {
        self.inner.group_id().as_slice().to_vec()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn two_clients_exchange_messages_and_restore_private_state() {
        let mut alice_provider = Provider::new();
        let alice_identity = Identity::new(&alice_provider, "user-alice:device-a").unwrap();
        let alice_public_key = alice_identity.public_key();
        let group_id = [7u8; 32];
        let mut alice_group = Group::create_new(&alice_provider, &alice_identity, &group_id).unwrap();

        let mut bob_provider = Provider::new();
        let bob_identity = Identity::new(&bob_provider, "user-bob:device-b").unwrap();
        let bob_key_package = bob_identity.create_key_package(&bob_provider).unwrap();
        let encoded_bob_package = bob_key_package.to_bytes().unwrap();
        let decoded_bob_package = KeyPackage::from_bytes(&alice_provider, &encoded_bob_package).unwrap();

        let add_result = alice_group.add_member(&mut alice_provider, &alice_identity, &decoded_bob_package).unwrap();
        let ratchet_tree = alice_group.export_ratchet_tree().unwrap();
        let mut bob_group = Group::join(&bob_provider, &add_result.welcome, &ratchet_tree).unwrap();

        let plaintext = "پیام خصوصی آزمایشی بهار".as_bytes();
        let ciphertext = alice_group.create_message(&alice_provider, &alice_identity, plaintext).unwrap();
        let decrypted = bob_group.process_message(&mut bob_provider, &ciphertext).unwrap().unwrap();
        assert_eq!(decrypted, plaintext);

        let snapshot = alice_provider.export_storage().unwrap();
        let restored_provider = Provider::from_storage(&snapshot).unwrap();
        let restored_identity = Identity::load(&restored_provider, "user-alice:device-a", &alice_public_key).unwrap();
        let mut restored_group = Group::load(&restored_provider, &group_id).unwrap();

        let second = restored_group.create_message(&restored_provider, &restored_identity, b"state restored").unwrap();
        let decrypted_second = bob_group.process_message(&mut bob_provider, &second).unwrap().unwrap();
        assert_eq!(decrypted_second, b"state restored");
    }

    #[test]
    fn rejects_corrupted_local_storage_snapshot() {
        assert!(parse_storage_snapshot(&[0, 0, 0, 0]).is_err());
    }
}
