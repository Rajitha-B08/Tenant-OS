import { useMemo } from "react";
import { getSubdomain } from "../utils/getSubdomain.js";

function useSubdomain() {
  // The hostname only changes with a full page load, so we compute it once
  return useMemo(() => getSubdomain(window.location.hostname), []);
}

export default useSubdomain;