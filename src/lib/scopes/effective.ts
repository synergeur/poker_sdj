export const SCOPE_MANAGER = "scope_manager";
export const ACCOUNTS = "accounts";
export const EMPLOYEES = "employees";
export const BADBEAT_ENTRY = "badbeat_entry";
export const BADBEAT_STATS = "badbeat_stats";
export const SCHEDULE = "schedule";
export const CASHIER = "cashier";
export const TIPS = "tips";
export const IN_DEV = "in_dev";
export const MY_INFORMATION = "my_information";
export const OVERVIEW = "overview";
export const PROMOTIONS_ENTRIES = "promotions_entries";
export const PROMOTIONS_STATS = "promotions_stats";
export const PROMOTIONS_BACK_EDIT = "promotions_back_edit";

const OWNER_SCOPES = [
  ACCOUNTS,
  BADBEAT_ENTRY,
  BADBEAT_STATS,
  CASHIER,
  EMPLOYEES,
  IN_DEV,
  MY_INFORMATION,
  OVERVIEW,
  PROMOTIONS_BACK_EDIT,
  PROMOTIONS_ENTRIES,
  PROMOTIONS_STATS,
  SCHEDULE,
  SCOPE_MANAGER,
  TIPS,
];

export function effectiveScopes(input: {
  isOwner: boolean;
  roleScopes: readonly string[];
  extraScopes: readonly string[];
}): string[] {
  const scopes = new Set<string>([...input.roleScopes, ...input.extraScopes]);
  if (input.isOwner) {
    for (const scope of OWNER_SCOPES) scopes.add(scope);
  }
  return [...scopes].sort();
}

export function hasEffectiveScope(
  input: {
    isOwner: boolean;
    roleScopes: readonly string[];
    extraScopes: readonly string[];
  },
  scope: string,
): boolean {
  return effectiveScopes(input).includes(scope);
}

export function hasScopeManager(input: {
  isOwner: boolean;
  roleScopes: readonly string[];
  extraScopes: readonly string[];
}): boolean {
  return hasEffectiveScope(input, SCOPE_MANAGER);
}
