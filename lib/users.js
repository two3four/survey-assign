import { staffUsers, checkPassword, verifyPassword } from './auth';
import { getStaffAccounts } from './sheets';

// Owner/admin accounts come from the STAFF_USERS env var (plain text, set in Vercel).
// Staff accounts created in the app live in the Staff tab (hashed passwords).
export async function authenticate(username, password) {
  const envUser = staffUsers().find((u) => u.username === username);
  if (envUser) {
    return checkPassword(password || '', envUser.password) ? { username: envUser.username, role: envUser.role } : null;
  }
  const acc = (await getStaffAccounts()).find((a) => a.Username === username);
  return acc && verifyPassword(password || '', acc.PasswordHash)
    ? { username: acc.Username, role: acc.Role === 'reviewer' ? 'reviewer' : 'staff' }
    : null;
}

export async function listStaffUsernames() {
  const fromEnv = staffUsers().filter((u) => u.role === 'staff').map((u) => u.username);
  // Reviewers are not assignable, so they are left out of the staff list.
  const fromSheet = (await getStaffAccounts()).filter((a) => a.Role !== 'reviewer').map((a) => a.Username);
  return [...new Set([...fromEnv, ...fromSheet])];
}

// Every account, with its role: owner/admin and staff from the env var, plus Staff-tab accounts.
export async function listAllAccounts() {
  const out = new Map();
  staffUsers().forEach((u) => out.set(u.username, { username: u.username, role: u.role || 'staff' }));
  (await getStaffAccounts()).forEach((a) => {
    if (!out.has(a.Username)) out.set(a.Username, { username: a.Username, role: a.Role === 'reviewer' ? 'reviewer' : 'staff' });
  });
  return [...out.values()];
}

export async function usernameTaken(username) {
  if (staffUsers().some((u) => u.username === username)) return true;
  return (await getStaffAccounts()).some((a) => a.Username === username);
}
