export class ZohoCrmError extends Error {
  constructor(message, statusCode = 0) {
    super(message);
    this.name = "ZohoCrmError";
    this.statusCode = statusCode;
  }
}

function httpsUrl(value, label) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${label} must be a valid URL`);
  }
  if (url.protocol !== "https:") {
    throw new Error(`${label} must use HTTPS`);
  }
  return url.origin;
}

export class ZohoCrmClient {
  constructor({ accountsBaseUrl, apiBaseUrl, clientId, clientSecret, refreshToken, fetchImpl = fetch }) {
    this.accountsBaseUrl = httpsUrl(accountsBaseUrl, "Zoho accounts URL");
    this.apiBaseUrl = httpsUrl(apiBaseUrl, "Zoho API URL");
    this.clientId = clientId;
    this.clientSecret = clientSecret;
    this.refreshToken = refreshToken;
    this.fetch = fetchImpl;
    this.accessToken = null;
    this.expiresAt = 0;
  }

  async getAccessToken() {
    if (this.accessToken && this.expiresAt > Date.now() + 60_000) {
      return this.accessToken;
    }

    const tokenUrl = new URL("/oauth/v2/token", this.accountsBaseUrl);
    const response = await this.fetch(tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        client_id: this.clientId,
        client_secret: this.clientSecret,
        refresh_token: this.refreshToken,
      }),
      signal: AbortSignal.timeout(15_000),
    });

    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new ZohoCrmError("Zoho OAuth returned an invalid response", response.status);
    }
    if (!response.ok || !payload.access_token) {
      throw new ZohoCrmError("Unable to obtain Zoho CRM access token", response.status);
    }

    const lifetimeSeconds = Number(payload.expires_in_sec ?? payload.expires_in ?? 3600);
    this.accessToken = payload.access_token;
    this.expiresAt = Date.now() + lifetimeSeconds * 1000;
    return this.accessToken;
  }

  async request(path, { method = "GET", body } = {}) {
    const accessToken = await this.getAccessToken();
    const url = new URL(`crm/v8/${path.replace(/^\/+/, "")}`, `${this.apiBaseUrl}/`);
    const response = await this.fetch(url, {
      method,
      headers: {
        Authorization: `Zoho-oauthtoken ${accessToken}`,
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(15_000),
    });

    if (response.status === 204) {
      return null;
    }
    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new ZohoCrmError("Zoho CRM returned an invalid response", response.status);
    }
    if (!response.ok) {
      throw new ZohoCrmError(`Zoho CRM request failed (${response.status})`, response.status);
    }
    return payload;
  }

  async upsertRecord(moduleApiName, record, uniqueField) {
    const result = await this.request(`${encodeURIComponent(moduleApiName)}/upsert`, {
      method: "POST",
      body: {
        data: [record],
        duplicate_check_fields: [uniqueField],
      },
    });
    const item = result?.data?.[0];
    if (item?.status !== "success") {
      throw new ZohoCrmError("Zoho CRM did not confirm the record upsert");
    }
    return item.details?.id ?? null;
  }

  async findRecord(moduleApiName, fieldApiName, value, fields) {
    const criteria = `(${fieldApiName}:equals:${value})`;
    const query = new URLSearchParams({
      criteria,
      fields: fields.join(","),
    });
    const result = await this.request(
      `${encodeURIComponent(moduleApiName)}/search?${query.toString()}`,
    );
    return result?.data?.[0] ?? null;
  }
}
