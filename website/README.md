# The website

Widgetkeeper's one-page website (widgetkeeper.thomassidor.com): what it is, every widget, the web
dashboards, the Widget Builder, the dashboard examples and how to get it. Every widget links to its
page in `docs/widgets/` on GitHub, so the guides stay in one place.

```sh
npm run website                    # builds, then http://127.0.0.1:8490
node website/build.mjs             # the published folder, in website/_site
npm run deploy:website             # builds afresh for its address and runs your deploy command
```

- `index.html` and `site.css` are the page. The widget grid isn't written there: `build.mjs` takes
  each widget's name and line from the README's overview, the groups from Add widget's
  `WIDGET_GROUPS` (`settings/dashboard-settings.js`) with their names from `locales/en.json`, and
  the version and forum topic from `.homeycompose/app.json`. A new widget shows up by itself once
  it has its overview entry and previews.
- The pictures stay in `docs/` (previews, showcase, web) and `assets/images/`; `build.mjs`'s
  `siteImages` lists where each is served, made smaller as WebP with sharp. A rebuild into the same
  folder keeps pictures newer than their source; the deploy always starts from an empty folder.
- The thin bar at the very top (`.ts-bar`), *← More projects on thomassidor.com*, is the same on
  each of the maker's sites; only its colours are this site's.
- *Works well with* (`#related`) has a card for each related project (Panelkeeper, Lightkeeper,
  Affald DK), each in that project's own colours, with a picture copied from its repo into
  `docs/related/` and its mark into `website/related/`. The texts are the same on those projects'
  sites and in the README's *Related projects*: change them in all places together.
- It loads nothing from other sites and has no script or inline style, so the server can send a
  strict Content-Security-Policy. The one `<script>` is the structured data
  (`type="application/ld+json"`, a schema.org `SoftwareApplication`), which browsers don't run.
  `test/website.test.ts` checks that, that every widget is there in one group with a described
  preview, that the description fits search results (155 characters), and that every picture and
  link resolves.
- Built for its address (`--base-url`, or the deploy), the page gets its canonical link, `og:url`,
  absolute picture addresses and the structured data, and the folder a `sitemap.xml` that
  `robots.txt` points to. The link preview is `images/social.jpg`, the App Store picture cropped
  to 1200×630.
- It shows the widgets of the branch it's built from and links their pages on that branch
  (`WK_WEBSITE_REF` overrides it). Widgets the latest release tag doesn't have are marked *New in
  x.y.0*, and the version shown is that tag's. 1.6.0's widgets went up before its release (the
  user's choice, 2026-12-13): deploy from the release branch, and again from `main` once it's
  released and merged, as the release branch may be deleted.
- `npm run deploy:website` reads two settings from the environment or `website/local.env`
  (gitignored), since the repo names no host:

  ```sh
  WK_WEBSITE_URL=https://widgetkeeper.thomassidor.com/
  WK_WEBSITE_DEPLOY=node ../sitekeeper/bin/hostctl deploy widgetkeeper.thomassidor.com --dir {dir}
  ```

  `{dir}` becomes the built folder; `-- --dry-run` builds it and prints the command. The site's
  server config is `sites/widgetkeeper.thomassidor.com/site.yaml` in `thomassidor/sitekeeper`.
