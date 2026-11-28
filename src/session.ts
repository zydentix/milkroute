import type { Role, Staff, Vendor } from '../shared/types';

export interface Session {
  user: Staff;
  vendor: Vendor | null;
  staff: Staff[];
  role: Role;
  acting: boolean; // super admin looking at a vendor
  demo?: boolean;
}

let demo = false;
export function isDemo() {
  return demo;
}
export function setDemo(v: boolean) {
  demo = v;
}
