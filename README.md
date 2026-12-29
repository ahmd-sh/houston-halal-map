# Houston halal map

A phone map of the [Houston Halal Suitable Restaurant Guide](https://docs.google.com/document/d/e/2PACX-1vQUd_eYVqpPA1WOAmt2HUuJVmwZDAkZNnKTnB5yZjz659ZUVCCENrd6vba2LBFRYjtUolTZv-NRzVwz/pub). It is not run by the guide's author and is not a certification.

`.github/workflows/refresh.yml` reads the guide every morning, places new addresses, rebuilds the page and puts it live. When a reading looks wrong (columns changed, many rows gone), it stops and the last good page stays up. After 3 days without a successful reading, the page tells its visitors. To refresh at any time, open Actions, pick **Refresh the map** and press **Run workflow**.

If a run refuses because the guide really did change a lot, run once by hand: `node scripts/read-guide.mjs && node scripts/geocode.mjs && node scripts/build.mjs --allow-unplaced --accept-big-change && node scripts/published.mjs`, then commit `data/`.

Roads, water and some address estimates: US Census Bureau. Address points: Texas Geographic Information Office.
