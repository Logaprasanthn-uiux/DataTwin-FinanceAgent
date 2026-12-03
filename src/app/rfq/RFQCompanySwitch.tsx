import { CompanySwitch } from "../components/CompanySwitch";
import * as store from "./rfqStore";

/** Header company switch for the RFQ module; the selection is shared via the RFQ store. */
export function RFQCompanySwitch() {
  const company = store.useActiveCompany();
  return <CompanySwitch value={company} onChange={store.setActiveCompany} />;
}
