function getId(value) {
  if (typeof value === "string") {
    return value;
  }
  return value?.id;
}

function getOrderId(object) {
  return (
    object.client_reference_id ??
    object.metadata?.orderId ??
    object.subscription_details?.metadata?.orderId ??
    object.parent?.subscription_details?.metadata?.orderId
  );
}

function getSubscriptionId(object) {
  return getId(object.subscription) ?? getId(object.parent?.subscription_details?.subscription);
}

async function mapEventToOrder(event, orders) {
  const object = event.data.object;
  const orderId =
    getOrderId(object) ??
    (await orders.findByStripeSubscriptionId(getSubscriptionId(object)));

  switch (event.type) {
    case "checkout.session.completed":
      return {
        orderId,
        stripeSessionId: object.id,
        stripeSubscriptionId: getId(object.subscription),
        stripeCustomerId: getId(object.customer),
        productKey: object.metadata?.productKey,
        mode: object.mode,
        sellerId: object.metadata?.sellerId,
        stripeAccountId: object.metadata?.connectedAccountId,
        paymentStatus: object.payment_status ?? "pending",
        amountTotal: object.amount_total ?? undefined,
        currency: object.currency ?? undefined,
      };
    case "checkout.session.async_payment_succeeded":
      return {
        orderId,
        stripeSessionId: object.id,
        paymentStatus: "paid",
        amountTotal: object.amount_total ?? undefined,
        currency: object.currency ?? undefined,
      };
    case "checkout.session.async_payment_failed":
      return { orderId, stripeSessionId: object.id, paymentStatus: "failed" };
    case "checkout.session.expired":
      return { orderId, stripeSessionId: object.id, paymentStatus: "expired" };
    case "invoice.paid":
      return {
        orderId,
        stripeSubscriptionId: getSubscriptionId(object),
        stripeCustomerId: getId(object.customer),
        paymentStatus: "paid",
        amountTotal: object.amount_paid ?? undefined,
        currency: object.currency ?? undefined,
      };
    case "invoice.payment_failed":
      return {
        orderId,
        stripeSubscriptionId: getSubscriptionId(object),
        stripeCustomerId: getId(object.customer),
        paymentStatus: "past_due",
        amountTotal: object.amount_due ?? undefined,
        currency: object.currency ?? undefined,
      };
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      return {
        orderId,
        stripeSubscriptionId: object.id,
        stripeCustomerId: getId(object.customer),
        subscriptionStatus:
          event.type === "customer.subscription.deleted" ? "canceled" : object.status,
      };
    default:
      return null;
  }
}

export function createPaymentStatusService({
  orders,
  webhookEvents,
  sellers,
  clock = () => new Date(),
}) {
  return {
    async process(event) {
      const existing = await webhookEvents.findByEventId(event.id);
      if (existing?.status === "processed") {
        return { duplicate: true, processed: false };
      }

      const receivedAt = new Date(event.created * 1000).toISOString();
      await webhookEvents.upsert({
        eventId: event.id,
        eventType: event.type,
        status: "processing",
        receivedAt,
      });

      try {
        const order = await mapEventToOrder(event, orders);
        let sellerProcessed = false;
        if (event.type === "account.updated" && sellers) {
          const account = event.data.object;
          const existingSeller = await sellers.findByStripeAccountId(account.id);
          const sellerId = account.metadata?.sellerId ?? existingSeller?.sellerId;
          if (sellerId) {
            await sellers.upsert({
              sellerId,
              stripeAccountId: account.id,
              country: account.country,
              email: account.email,
              chargesEnabled: account.charges_enabled,
              payoutsEnabled: account.payouts_enabled,
              detailsSubmitted: account.details_submitted,
            });
            sellerProcessed = true;
          }
        }
        if (order) {
          if (!order.orderId) {
            throw new Error(`Stripe event ${event.type} is missing a mapped order`);
          }
          order.lastEventCreated = event.created;
          if (typeof orders.upsertIfNewer === "function") {
            await orders.upsertIfNewer(order);
          } else {
            await orders.upsert(order);
          }
        }

        await webhookEvents.upsert({
          eventId: event.id,
          eventType: event.type,
          status: order || sellerProcessed ? "processed" : "ignored",
          receivedAt,
          processedAt: clock().toISOString(),
        });
        return { duplicate: false, processed: Boolean(order || sellerProcessed) };
      } catch (processingError) {
        try {
          await webhookEvents.upsert({
            eventId: event.id,
            eventType: event.type,
            status: "failed",
            receivedAt,
          });
        } catch (ledgerError) {
          throw new AggregateError(
            [processingError, ledgerError],
            "Webhook processing and failure recording both failed",
          );
        }
        throw processingError;
      }
    },
  };
}
