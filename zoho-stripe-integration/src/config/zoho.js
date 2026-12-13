export function getZohoConfig(env = process.env) {
  const required = [
    "ZOHO_ACCOUNTS_BASE_URL",
    "ZOHO_API_BASE_URL",
    "ZOHO_CLIENT_ID",
    "ZOHO_CLIENT_SECRET",
    "ZOHO_REFRESH_TOKEN",
    "ZOHO_ORDERS_MODULE_API_NAME",
    "ZOHO_WEBHOOK_EVENTS_MODULE_API_NAME",
    "ZOHO_CONNECT_SELLERS_MODULE_API_NAME",
  ];
  const missing = required.filter((key) => !env[key]);
  if (missing.length) {
    throw new Error(`Missing Zoho configuration: ${missing.join(", ")}`);
  }

  return {
    accountsBaseUrl: env.ZOHO_ACCOUNTS_BASE_URL,
    apiBaseUrl: env.ZOHO_API_BASE_URL,
    clientId: env.ZOHO_CLIENT_ID,
    clientSecret: env.ZOHO_CLIENT_SECRET,
    refreshToken: env.ZOHO_REFRESH_TOKEN,
    ordersModule: env.ZOHO_ORDERS_MODULE_API_NAME,
    webhookEventsModule: env.ZOHO_WEBHOOK_EVENTS_MODULE_API_NAME,
    sellersModule: env.ZOHO_CONNECT_SELLERS_MODULE_API_NAME,
    orderFields: {
      key: env.ZOHO_ORDER_KEY_FIELD || "External_Order_ID",
      session: env.ZOHO_ORDER_SESSION_FIELD || "Stripe_Checkout_Session_ID",
      subscription: env.ZOHO_ORDER_SUBSCRIPTION_FIELD || "Stripe_Subscription_ID",
      customer: env.ZOHO_ORDER_CUSTOMER_FIELD || "Stripe_Customer_ID",
      product: env.ZOHO_ORDER_PRODUCT_FIELD || "Product_Key",
      mode: env.ZOHO_ORDER_MODE_FIELD || "Checkout_Mode",
      seller: env.ZOHO_ORDER_SELLER_FIELD || "Seller_ID",
      connectedAccount: env.ZOHO_ORDER_CONNECTED_ACCOUNT_FIELD || "Stripe_Connected_Account_ID",
      paymentStatus: env.ZOHO_ORDER_PAYMENT_STATUS_FIELD || "Payment_Status",
      subscriptionStatus: env.ZOHO_ORDER_SUBSCRIPTION_STATUS_FIELD || "Subscription_Status",
      amount: env.ZOHO_ORDER_AMOUNT_FIELD || "Amount_Total",
      currency: env.ZOHO_ORDER_CURRENCY_FIELD || "Currency",
      lastEventCreated: env.ZOHO_ORDER_LAST_EVENT_CREATED_FIELD || "Last_Stripe_Event_Created",
    },
    eventFields: {
      key: env.ZOHO_EVENT_KEY_FIELD || "Stripe_Event_ID",
      type: env.ZOHO_EVENT_TYPE_FIELD || "Stripe_Event_Type",
      status: env.ZOHO_EVENT_STATUS_FIELD || "Processing_Status",
      receivedAt: env.ZOHO_EVENT_RECEIVED_AT_FIELD || "Received_At",
      processedAt: env.ZOHO_EVENT_PROCESSED_AT_FIELD || "Processed_At",
    },
    sellerFields: {
      key: env.ZOHO_SELLER_KEY_FIELD || "External_Seller_ID",
      account: env.ZOHO_SELLER_STRIPE_ACCOUNT_FIELD || "Stripe_Account_ID",
      country: env.ZOHO_SELLER_COUNTRY_FIELD || "Country",
      email: env.ZOHO_SELLER_EMAIL_FIELD || "Email",
      chargesEnabled: env.ZOHO_SELLER_CHARGES_ENABLED_FIELD || "Charges_Enabled",
      payoutsEnabled: env.ZOHO_SELLER_PAYOUTS_ENABLED_FIELD || "Payouts_Enabled",
      detailsSubmitted: env.ZOHO_SELLER_DETAILS_SUBMITTED_FIELD || "Details_Submitted",
    },
  };
}
