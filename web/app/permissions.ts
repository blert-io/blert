import 'server-only';

import { getSession } from './auth';

type OlmPermission = 'edit_labels' | 'view_answers';

type Permission = `olm.${OlmPermission}`;

const ROLE_PERMISSIONS = new Map<string, Permission[]>([
  ['admin', ['olm.edit_labels', 'olm.view_answers']],
]);

export async function hasPermission(permission: Permission): Promise<boolean> {
  const session = await getSession();
  const role = session?.user.role ?? null;
  if (role === null) {
    return false;
  }

  return ROLE_PERMISSIONS.get(role)?.includes(permission) ?? false;
}
