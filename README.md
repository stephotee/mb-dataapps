# mb-dataapps

Metabase data apps for https://cherry-fathom.metabaseapp.com.

This repository is the Git remote that Metabase Remote sync reads, on branch
`app/ecommerce-drilldown`. Metabase pulls every app in it from that branch.

| App | Folder | Opens at |
|---|---|---|
| E-commerce Insights Explorer: the E-commerce Insights overview with an immersive, storytelling drill-down | `data_apps/ecommerce-insights/` | `/apps/ecommerce-insights` |
| How employers are screening for AI in senior roles: 96,213 senior job posts as a moving particle graphic | `data_apps/senior-jobs-viz/` | `/apps/senior-jobs-viz` |

Metabase sets the layout, so each app stays where it is:

- `data_apps/<slug>/` holds an app's source, manifest (`data_app.yaml`) and built bundle (`dist/index.js`).
- `collections/data_apps/data_app__<slug>.yaml` and `collections/data_apps/data_app__<slug>/` hold its questions and actions.
- `collections/main/` and `databases/` hold the synced Examples collection, Library, and table metadata.

To add an app, scaffold it from the repository root with `mb data-app scaffold <slug>`. Ship a change
by committing the app's folder (`dist/index.js` included) with its collection files, pushing, and
importing (`mb git-sync import --merge --profile cherry-fathom`).

Never commit `.env.local`: it holds a preview-only API key.
