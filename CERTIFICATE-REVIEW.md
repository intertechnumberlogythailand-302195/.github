# Certificate review

## Parsed details

- Format: X.509 certificate with an RSA public key; the PEM is not a private key.
- Subject: `CN=A`.
- Issuer: `CN=A` (same as the subject; this suggests a self-issued certificate, but the trust chain was not validated).
- Validity: 2026-10-23 16:56:15 UTC through 2029-10-23 16:56:15 UTC.
- Subject Alternative Name: none present.

## Assessment

The certificate does not identify a person, organization, or service hostname. Its contents cannot establish that it belongs to the user or to a World Bank MCP endpoint. Because it has no Subject Alternative Name, it is not suitable for normal HTTPS hostname verification. Do not trust or install it as a certificate authority without independently verifying its source and trust chain.
