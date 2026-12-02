# mbda-drilldown

Metabase data app: the E-commerce Insights overview with an immersive, storytelling drill-down.

This repository is the Git remote that Metabase Remote sync reads. Metabase pulls the app from it.

- `data_apps/<slug>/` holds the app's source, manifest and built bundle.
- `collections/data_apps/` holds the app's questions.

Never commit `.env.local`: it holds a preview-only API key.
