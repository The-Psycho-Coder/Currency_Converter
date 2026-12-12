# Ratewise Currency Converter

A responsive, no-sign-up currency converter. It uses public exchange-rate services without API keys, tries a second provider if the first is unavailable, and saves recently fetched rates in the browser for offline fallback.

## Run locally

Open `index.html` in a browser. An internet connection is needed to retrieve the latest rates on first use; saved rates remain available in that browser if the services are unreachable.

## Publish

Enable GitHub Pages once in the repository settings: **Settings → Pages → Build and deployment → Source: GitHub Actions**. The workflow deploys the site when changes are pushed to `currency_converter_feature`. After a successful deployment, visit:

https://the-psycho-coder.github.io/Currency_Converter/

Rates are provided by [open.er-api.com](https://open.er-api.com/) with [Frankfurter](https://frankfurter.dev/) as a fallback. Exchange rates are indicative and may differ from rates offered by banks or payment providers.
