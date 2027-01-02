export const ADMIN_ORIGIN='https://veylqon.pages.dev';
export const ADMIN_ENTRY=ADMIN_ORIGIN+'/fitvyn-admin/201/index.html';
export const SKILQON_ADMIN_ENTRY='https://mentorslate.veylqon.pages.dev/mentorslate/s/A001.html';
const SKILQON_ALLOWED=/^https:\/\/mentorslate\.veylqon\.pages\.dev\/mentorslate\/s\/A(?:00[1-9]|0[1-3][0-9]|04[0-8])\.html(?:\?id=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?$/;
const ALLOWED=/^https:\/\/veylqon\.pages\.dev\/fitvyn-admin\/(?:(?:20[1-9]|21[0-8])\/index\.html)?$/;
// Exact raw ASCII URL matching avoids parser normalization of encoded
// traversal, user info, alternate ports and lookalike domains. No query or hash.
export function isAdminNavigationAllowed(raw){
 return typeof raw==='string'&&raw.length<=300&&!/[\s\\%#]/.test(raw)&&(ALLOWED.test(raw)||SKILQON_ALLOWED.test(raw));
}
