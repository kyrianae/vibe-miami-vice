"""Chiffrement dédié pour l'export de secret vers un service account
Keycloak (plan-mark4.md action 9, « Token de service »).

Paire de clés asymétrique RSA **indépendante** du JWT/client_secret du
service account (justification actée avec l'utilisateur : un JWT Keycloak
est de courte durée mais rejouable tel quel par son détenteur - le
chiffrer avec une clé dérivée de lui-même ne protégerait contre rien,
puisqu'un attaquant en possession du JWT peut de toute façon rappeler la
route en clair). Générée INCONDITIONNELLEMENT à la création de tout
service account (révision du 2026-11-30, cf. `routes_service_tokens.py`)
ou à la rotation ; la clé privée n'est **jamais
stockée** côté backend (affichée une seule fois à l'appelant, à charge de
l'opérateur de la copier), seule la clé publique est persistée
(`service_token.public_key`, PEM).

Fichier volontairement autonome (même esprit que `secret_crypto.py`) :
aucun import de `app.py`/`routes_*.py`/`db.py`. Contrairement à
`secret_crypto.py`, pas de clé lue depuis une variable d'environnement :
chaque paire est propre à un service account, générée à la volée.

Schéma de chiffrement retenu pour `seal_secret` (choix d'implémentation
assumé, non explicité par le plan - signalé au rapport worker) : enveloppe
hybride RSA-OAEP(SHA-256) + AES-256-GCM, **pas** RSA direct sur le texte en
clair. RSA-OAEP avec une clé 2048 bits et un hash SHA-256 ne peut chiffrer
qu'environ 190 octets de texte en clair au maximum (2048/8 - 2*32 - 2) -
trop court pour garantir qu'un attribut `secret` de taille arbitraire
tienne toujours. Une clé AES-256 est donc générée aléatoirement à CHAQUE
appel de `seal_secret` (jamais réutilisée), chiffre le texte en clair en
AES-256-GCM (confidentialité + intégrité, nonce 96 bits aléatoire), et
c'est cette clé AES (32 octets, largement sous la limite OAEP) qui est
elle-même chiffrée par RSA-OAEP avec la clé publique du service account.
"""
import base64
import os

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

_RSA_KEY_SIZE_BITS = 2048
_RSA_PUBLIC_EXPONENT = 65537
_AES_NONCE_SIZE_BYTES = 12

SEAL_ALGORITHM = "RSA-OAEP-SHA256+AES-256-GCM"


class ServiceTokenCryptoError(RuntimeError):
    """Échec de génération de clé ou de scellement pour un service account
    (clé publique syntaxiquement invalide, notamment)."""


def generate_keypair():
    """Génère une nouvelle paire RSA dédiée à un service account. Retourne
    `(private_pem, public_pem)`, deux chaînes PEM (`str`, ASCII) :
    `private_pem` n'est JAMAIS stockée par l'appelant (affichée une seule
    fois, à la création ou à la rotation) ; `public_pem` seule est destinée
    à être persistée (`service_token.public_key`)."""
    private_key = rsa.generate_private_key(public_exponent=_RSA_PUBLIC_EXPONENT, key_size=_RSA_KEY_SIZE_BITS)
    private_pem = private_key.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    ).decode("ascii")
    public_pem = private_key.public_key().public_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    ).decode("ascii")
    return private_pem, public_pem


def seal_secret(plaintext, public_key_pem):
    """Scelle `plaintext` (`str`) pour le seul détenteur de la clé privée
    correspondant à `public_key_pem` (PEM `str`). Retourne un dict
    JSON-sérialisable `{"algorithm", "encrypted_key", "nonce",
    "ciphertext"}` (les trois derniers champs en base64 standard) - voir
    docstring de module pour le détail du schéma hybride. Lève
    `ServiceTokenCryptoError` si `public_key_pem` n'est pas une clé publique
    PEM valide."""
    try:
        public_key = serialization.load_pem_public_key(public_key_pem.encode("ascii"))
    except (ValueError, TypeError) as e:
        raise ServiceTokenCryptoError(f"Clé publique de service account invalide : {e}") from e

    aes_key = AESGCM.generate_key(bit_length=256)
    nonce = os.urandom(_AES_NONCE_SIZE_BYTES)
    ciphertext = AESGCM(aes_key).encrypt(nonce, plaintext.encode("utf-8"), None)

    encrypted_key = public_key.encrypt(
        aes_key,
        padding.OAEP(mgf=padding.MGF1(algorithm=hashes.SHA256()), algorithm=hashes.SHA256(), label=None),
    )

    return {
        "algorithm": SEAL_ALGORITHM,
        "encrypted_key": base64.b64encode(encrypted_key).decode("ascii"),
        "nonce": base64.b64encode(nonce).decode("ascii"),
        "ciphertext": base64.b64encode(ciphertext).decode("ascii"),
    }
