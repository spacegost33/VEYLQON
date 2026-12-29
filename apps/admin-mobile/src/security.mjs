export const ADMIN_ORIGIN='https://veylqon.pages.dev';
export const ADMIN_ENTRY=ADMIN_ORIGIN+'/fitvyn-admin/201/index.html';
const ALLOWED=/^https:\/\/veylqon\.pages\.dev\/fitvyn-admin\/(?:(?:20[1-9]|21[0-8])\/index\.html)?$/;
// Exact raw ASCII URL matching avoids parser normalization of encoded
// traversal, user info, alternate ports and lookalike domains. No query or hash.
export function isAdminNavigationAllowed(raw){
 return typeof raw==='string'&&raw.length<=300&&!/[\s\\%?#]/.test(raw)&&ALLOWED.test(raw);
}
