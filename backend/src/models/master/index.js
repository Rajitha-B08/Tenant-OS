import { getMasterConnection } from "../../config/database.js";
import { tenantSchema } from "./Tenant.js";
import { tenantEventSchema } from "./TenantEvent.js";
import { subscriptionSchema } from "./Subscription.js";
import { invoiceSchema } from "./Invoice.js";

// Existing models
export const getTenantModel = () => {
  const connection = getMasterConnection();
  return connection.models.Tenant ||
    connection.model("Tenant", tenantSchema);
};

export const getTenantEventModel = () => {
  const connection = getMasterConnection();
  return connection.models.TenantEvent ||
    connection.model("TenantEvent", tenantEventSchema);
};

// Your subscription model
export const getSubscriptionModel = () => {
  const connection = getMasterConnection();
  return connection.models.Subscription ||
    connection.model("Subscription", subscriptionSchema, "subscriptions");
};

// Your invoice/billing model
export const getInvoiceModel = () => {
  const connection = getMasterConnection();
  return connection.models.Invoice ||
    connection.model("Invoice", invoiceSchema, "invoices");
};