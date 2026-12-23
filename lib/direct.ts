/**
 * Some web hosts stop requests from servers to WordPress's form addresses, but let visitors through.
 * When the live site and WordPress share a domain (www.shop.com and cms.shop.com), the visitor's own
 * browser sends those few requests straight to WordPress. The plugin decides whether that is possible.
 */

/** `origin` is the live address WordPress accepts, `domain` the one that shared cookies belong to. */
export type Direct = { origin: string; domain: string };

const within = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

/** Reads the plugin's answer. Anything unexpected means the requests go through this app as usual. */
export function readDirect(answer: string, wpUrl: string, site: string): Direct | null {
  try {
    const { origin, domain } = JSON.parse(answer);
    if (origin !== site || typeof domain !== "string" || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain)) return null;
    return within(new URL(site).hostname, domain) && within(new URL(wpUrl).hostname, domain) ? { origin, domain } : null;
  } catch {
    return null;
  }
}

const FORM_ADDRESS = /\/(wp-comments-post\.php|wp-admin\/admin-(ajax|post)\.php)$/;

export function isFormAddress(path: string, query: URLSearchParams): boolean {
  return FORM_ADDRESS.test(path) || (/\/wp-login\.php$/.test(path) && query.get("action") === "postpass");
}

/** Forms, pictures and styles can follow a redirect to WordPress. A script's request cannot do so with its cookies. */
export const canFollow = (fetchMode: string | null) => fetchMode === "navigate" || fetchMode === "no-cors";

const SHARED_COOKIE = /^(wordpress_logged_in_|wp-postpass_|comment_author_|woocommerce_|wp_woocommerce_session_|edd_)/;

/** Lets both addresses read the cookies that say who the visitor is. */
export function shareCookie(cookie: string, direct: Direct | null): string {
  return direct && SHARED_COOKIE.test(cookie) ? `${cookie}; Domain=${direct.domain}` : cookie;
}

/** Whether this visitor is not logged in on the live site. */
export const isGuest = (cookies: string) => !/(^|;\s*)wordpress_logged_in_/.test(cookies);

/**
 * Site owners are often logged in on the WordPress address in the same browser. This tells WordPress
 * to ignore that login, because the page was made for a guest.
 */
export const asGuest = (url: string, guest: boolean) => (guest ? `${url}${url.includes("?") ? "&" : "?"}headlessnext_guest=1` : url);

/** Runs before the page's own scripts and sends their admin-ajax requests to WordPress, with cookies. */
function browserScript(wpUrl: string, guest: boolean): string {
  const base = JSON.stringify(wpUrl).replace(/</g, "\\u003c");
  return `<script>(function(w,b,g){
function to(u){try{u=new URL(u,document.baseURI)}catch(e){return ""}
if(!/\\/wp-admin\\/admin-ajax\\.php$/.test(u.pathname))return "";
var t=u.origin===location.origin?b+u.pathname+u.search:u.href.indexOf(b+"/")===0?u.href:"";
return t&&g?t+(t.indexOf("?")<0?"?":"&")+"headlessnext_guest=1":t}
var open=XMLHttpRequest.prototype.open;
XMLHttpRequest.prototype.open=function(m,u){var a=[].slice.call(arguments),t=to(u);if(t)a[1]=t;var r=open.apply(this,a);if(t)this.withCredentials=true;return r};
var get=w.fetch;
if(get)w.fetch=function(i,o){var q=typeof Request!=="undefined"&&i instanceof Request,t=to(q?i.url:i);
if(!t)return get.apply(w,arguments);
return get.call(w,q?new Request(t,i):t,Object.assign({},o,{credentials:"include"}))};
})(window,${base},${guest})</script>`;
}

export function addBrowserScript(html: string, wpUrl: string, guest: boolean): string {
  return html.replace(/<head(\s[^>]*)?>/i, (head) => head + browserScript(wpUrl, guest));
}
