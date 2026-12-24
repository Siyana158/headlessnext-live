# HeadlessNext Live Site

Puts an existing WordPress site online through Next.js with the design it already has.
The site keeps its own theme, page builder and plugins, and nobody has to touch the Next.js code.
This is a test version.

## Put a site online

WordPress must be on the internet with HTTPS. Vercel cannot open a site on your own computer.

1. Get the HeadlessNext Live Site plugin (`headlessnext-live.zip`), which is not in this repository. Install it under Plugins > Add New > Upload, and activate it.
2. Open Settings > Live Site and copy the key.
3. Press **Deploy to Vercel**, sign in, and paste the key as `HEADLESSNEXT_KEY`.
4. Open the new site once. WordPress then knows its address, and edits appear on the live site by themselves.

To use your own domain, add it in Vercel, deploy again, then enter it under Settings > Live Site in WordPress.
Give both sites addresses on the same domain, such as `www.example.com` and `cms.example.com`. Some web hosts stop
comments, password pages and `admin-ajax.php` requests that come from Vercel's servers. On a shared domain the
visitor's own browser sends those to WordPress.
The Deploy button copies the public repository named in `HEADLESSNEXT_LIVE_REPO`. That repository must exist first.

## Updates

Every build on Vercel installs the newest release, which is the `stable` branch of this repository.
WordPress shows when a newer version is out. To install it from there, make a Deploy Hook once: in Vercel open the
project, then Settings > Git > Deploy Hooks, and paste its address under Settings > Live Site in WordPress.
**Redeploy** in Vercel does the same. If an update fails to build, the site that is online stays online.

- Pages and files that you add stay. Changes to files that came with the app are replaced, and so is `package.json`.
- Set `HEADLESSNEXT_VERSION` in Vercel to a version such as `v0.2.0` to stay on it, or to `off` to build your own files.

To release a version: raise it with `npm version 0.2.1 --no-git-tag-version`, test it on `main`, then tag it and move
`stable`: `git tag v0.2.1 && git push origin v0.2.1 main:stable`. Every site gets it at its next build.

## Check a site first

`npm run check-site -- <WordPress URL> <live URL>` opens the site's pages in both places and reports
differences in status, title, text and design classes, links that still point to WordPress, and broken files.
It only reads pages. It does not compare screenshots, and it does not send forms or place orders.

## Work on it

1. Copy `.env.example` to `.env.local` and paste the key.
2. `npm install`, `npm run build`, `npm start`, then open http://localhost:3105/
3. `npm test` runs the unit tests.

## How it works

- `app/[[...slug]]/route.ts` fetches the page from WordPress, points its URLs at the live site and caches it.
- Cart, checkout, account, search, REST and form requests go straight to WordPress and are never cached.
  So does any page that WordPress itself marks as not cacheable, and any visitor with a cart, login or comment cookie.
- On a shared domain, comments, page passwords, `admin-ajax.php` and `admin-post.php` go from the browser to WordPress
  (`lib/direct.ts` and the plugin). WordPress accepts them only from the live address, and the visitor's login,
  cart, comment and page-password cookies are then valid on the whole domain, so every site on it must be trusted.
- `/wp-admin/`, `/wp-login.php` and previews open on WordPress. `xmlrpc.php` is blocked.
- Every change in WordPress refreshes all cached pages, because one edit can change menus and lists too.
- Cached pages older than `MAX_PAGE_AGE_SECONDS` (6 hours by default) are fetched again, so forms do not expire.
- To replace one page with React, add its own route, such as `app/about/page.tsx`.
- The hosting in front of this app must set `X-Forwarded-For` itself, or visitors could fake their address. Vercel does.

## Known limits

- Vercel accepts uploads up to 4.5 MB per request by default, and its free plan is not for business sites.
- Plugins licensed to one domain, reCAPTCHA keys and social logins need the live domain added in their own settings.
- Prices or languages chosen by the visitor's country are not separated in the cache.
- A login made on the WordPress address does not carry over to the live address.
- Both addresses can be found by search engines. Canonical links on the live site point to the live site.
- A host firewall may refuse other requests from Vercel too and then has to allow them.

## Tested on local sites

- 17 local WordPress sites, up to 13 pages each: shops, LMS, news, portfolio and page-builder sites, including
  plain permalinks, `index.php` permalinks and folder names with spaces.
- Installing the zip, connecting with only the key, and pages refreshing after an edit and a deletion.
- Password-protected pages, a cart per visitor, partial files for video, and WordPress being down.
- An earlier version: a guest order with cash on delivery, and Contact Form 7 with a file upload.

## Tested online

- One WordPress site on shared hosting with the live site on Vercel, put online with the Deploy button.
- 15 pages compared, a form, a page password, comments, `admin-ajax.php`, and an edit reaching the live site.
- WooCommerce on that site: simple, variable and virtual products, separate carts, a coupon, shipping, cash on delivery
  through the block and the classic checkout, sign-up, login, logout, order history, a price change, and links in email.
- Stripe in test mode on that site: a card payment through both checkouts, a declined card, a retry with a card that
  asks for 3-D Secure, and Stripe's own notice reaching the order.
- Elementor (free): layout, fonts, tabs, accordion, carousel, lightbox, video, and an edit reaching the live site.
- Contact Form 7 with a file field, and WPForms Lite with and without a page reload. When the owner is logged in to
  WordPress in the same browser, WPForms needs version 0.3.3 of the plugin.

## Not tested yet

- Refunds, subscriptions, other payment services, wallets such as Google Pay, email delivery, Elementor Pro and other
  page builders and form plugins on that setup.

## Speed demo

Set `SPEED_DEMO=1`, restart, and open http://localhost:3105/speed-demo
It times the same page from WordPress and from Next.js in the visitor's browser.
Leave it off on a customer's site, because it shows the WordPress address.
The texts and pages in `app/(demo)/speed-demo/page.tsx` describe this test computer.
