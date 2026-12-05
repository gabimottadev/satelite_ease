# SateliteEase — Global Visual Intelligence Platform

[Português (Brasil)](README.md)

SateliteEase is a self-hosted geospatial dashboard that brings public environmental, orbital and civic data into a consistent interface. It aims to make fragmented public APIs easier to explore and understand, especially for Portuguese-speaking users, educators and developers.

## Features

- Interactive 2D maps and a 3D globe with estimated satellite orbits.
- Earthquake and natural-event data, weather and modeled air quality.
- Brazilian administrative geography from IBGE and public-service map layers.
- Source attribution, cache and freshness indicators, and explicit provider errors.
- GeoJSON and CSV exports where supported.

The application also includes public mobility and aggregate cybersecurity data modules. See the [complete Portuguese documentation](README.md) and [third-party notices](THIRD_PARTY_NOTICES.md) for coverage, limitations and provider terms.

## Quick start

Requires Node.js 22.12 or newer, npm and internet connectivity.

```sh
git clone https://github.com/gabimottadev/satelite_ease.git
cd satelite_ease
npm ci
npm run dev
```

Open http://127.0.0.1:5173. The local Express API runs on port 8787. No API key is required for the default configuration.

```sh
npm test
npm run build
npm start
```

The production build is served locally at http://127.0.0.1:8787.

## Architecture

React and TypeScript power the interface; Leaflet and Three.js provide map and globe visualization. Node.js and Express handle source adapters, validation, caching and provider errors. Satellite.js computes estimated orbital positions.

## Project goals

Improve reproducibility, accessibility, source-adapter reliability, automated testing and multilingual documentation. External contributions are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md).

## Responsible use and data rights

This is an educational and exploratory tool, not an emergency alert, navigation or operational decision system. Data can be delayed, incomplete or inaccurate. Do not use it to identify, target or monitor individuals. Respect provider terms and rate limits. Public access does not mean unrestricted redistribution. Third-party data and imagery retain their own conditions; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Security

See [SECURITY.md](SECURITY.md) for responsible disclosure.

## License / Licença

Original project code is released under the [MIT License](LICENSE). Third-party code, data, and imagery retain their respective terms; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
