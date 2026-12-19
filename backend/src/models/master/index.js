import { getMasterConnection } from "../../config/database.js";
import { tenantSchema } from "./Tenant.js";
import { tenantEventSchema } from "./TenantEvent.js";

// Models are bound to the master connection,
// never to Mongoose's global default connection.
export const getTenantModel = () => {
  const connection = getMasterConnection();
  return connection.models.Tenant || connection.model("Tenant", tenantSchema);
};

export const getTenantEventModel = () => {
  const connection = getMasterConnection();
  return (
    connection.models.TenantEvent ||
    connection.model("TenantEvent", tenantEventSchema)
  );
};
