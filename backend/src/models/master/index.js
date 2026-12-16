import { getMasterConnection } from "../../config/database.js";
import { tenantSchema } from "./Tenant.js";

// The Tenant model is bound to the master connection,
// never to Mongoose's global default connection.
export const getTenantModel = () => {
  const connection = getMasterConnection();
  return connection.models.Tenant || connection.model("Tenant", tenantSchema);
};
