import { notFound } from "next/navigation";
import { connection } from "next/server";
import { config } from "@/lib/config";
import { Comparison } from "./comparison";

/** Pages offered in the demo. Change these to match the connected WordPress site. */
const PAGES = [
  { label: "Shop", path: "/shop/" },
  { label: "Product", path: "/product/desk-lamp/" },
  { label: "Elementor page", path: "/headless-proto-elementor/" },
  { label: "Block page", path: "/about-us/" },
];

export default async function SpeedDemo() {
  await connection();
  // Off by default: this page shows visitors the address of the WordPress server.
  if (process.env.SPEED_DEMO !== "1") notFound();

  return (
    <>
      <a className="skip" href="#compare">Skip to the comparison</a>
      <header className="intro">
        <p className="brand">HeadlessNext</p>
        <h1>Same WordPress page. Shorter&nbsp;wait.</h1>
        <p className="lead">
          Both windows show one WordPress site. The left one comes straight from WordPress, the right one through
          Next.js. Nothing was redesigned or rebuilt.
        </p>
      </header>

      <main>
        <Comparison pages={PAGES} wordpressUrl={config.wpUrl} />

        <section className="split" aria-labelledby="how">
          <h2 id="how">Why the wait is shorter</h2>
          <div>
            <p>
              WordPress normally builds the page again for each visitor: it runs the theme and plugins and reads the
              database. Next.js keeps the finished page and hands it over right away.
            </p>
            <p>
              You keep editing in WordPress, and WordPress can tell Next.js to refresh its stored pages. Cart, checkout and
              account pages are never stored, so they take about as long as WordPress does.
            </p>
          </div>
        </section>

        <section className="split" aria-labelledby="tested">
          <h2 id="tested">What works on this test site</h2>
          <table>
            <thead>
              <tr><th scope="col">Part of the site</th><th scope="col">Status</th></tr>
            </thead>
            <tbody>
              <tr><td>Block, Elementor and product page designs</td><td>Tested</td></tr>
              <tr><td>Cart and guest checkout, cash on delivery</td><td>Tested</td></tr>
              <tr><td>Contact Form 7, with a file upload</td><td>Tested</td></tr>
              <tr><td>Automatic refresh from the WordPress plugin</td><td className="open">Not tested yet</td></tr>
              <tr><td>Card payments</td><td className="open">Not tested yet</td></tr>
              <tr><td>Logged-in customers</td><td className="open">Not tested yet</td></tr>
            </tbody>
          </table>
        </section>

        <section className="split" aria-labelledby="measured">
          <h2 id="measured">How this is measured</h2>
          <div>
            <p>
              Your browser asks each side for the page three times, one after the other, and shows the middle result.
              The time is how long the server takes to start answering, not how long the whole page takes to load. One
              untimed request to each side comes first.
            </p>
            <p>
              This is a test computer. PHP&rsquo;s code cache (OPcache) is on, but WordPress has no page cache here. On a site
              that already has one, the difference will be smaller.
            </p>
          </div>
        </section>
      </main>
    </>
  );
}
