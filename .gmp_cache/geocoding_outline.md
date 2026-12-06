# Return the Building Outline for Latitude/Longitude Coordinates

This sub-workflow demonstrates how to retrieve the latitude/longitude
coordinates of a building outline (`displayPolygon`) for a given set of
latitude/longitude coordinates using the `SearchDestinations` method in the
Geocoding API v4.

## Prerequisites

-   **API Key or OAuth Token:** A valid Google Cloud API key with the Geocoding
    API enabled, or an OAuth 2.0 token with the
    `https://www.googleapis.com/auth/maps-platform.geocode` scope.
-   **Reverse Geocoding Familiarity:** Understanding how to pass coordinate
    pairs to resolve places and addresses.

--------------------------------------------------------------------------------

## Workflow Steps

### 1. Construct the HTTP POST Request

Send an HTTP `POST` request to the `destinations` endpoint:

```http
POST https://geocode.googleapis.com/v4/geocode/destinations
```

### 2. Configure Request Headers

Include your authentication credentials, content type, usage attribution header,
and a `FieldMask` specifying the `displayPolygon` field.

> **Important:** The `X-Goog-FieldMask` header is **required**. There is no
> default list of returned fields; omitting the field mask returns an error. To
> minimize processing time and payload size, request only the fields needed for
> the building outline (e.g., `destinations.primary.displayPolygon`).

Header                    | Value                                                                                               | Description
:------------------------ | :-------------------------------------------------------------------------------------------------- | :----------
`Content-Type`            | `application/json`                                                                                  | Specifies a JSON payload.
`X-Goog-Api-Key`          | `YOUR_API_KEY`                                                                                      | Your Google Maps Platform API key.
`X-Goog-FieldMask`        | `destinations.primary.place,destinations.primary.structureType,destinations.primary.displayPolygon` | Restricts the response to the primary place ID, structure type, and building outline polygon.
`X-Goog-Maps-Solution-ID` | `gmp_git_agentskills_v1`                                                                            | Required usage attribution header.

### 3. Define the JSON Request Body

Use the `locationQuery` parameter to pass the target `latitude` and `longitude`.
To specifically isolate building outlines and maximize geometric accuracy,
configure the `placeFilter` object:

-   **`"structureType": "BUILDING"`**: Filters the results to return structures
    that represent buildings rather than points, subsections, or larger grounds.
-   **`"addressability": "ANY"`**: Highly recommended when you only need
    geometric attributes like building outlines, as it does not restrict results
    to places with clear street-level addresses, improving geometric accuracy.
    *(Use `"PRIMARY"` instead if you also require a clear street-level
    address).*

```json
{
  "locationQuery": {
    "location": {
      "latitude": 37.37348780,
      "longitude": -122.05678064
    },
    "placeFilter": {
      "structureType": "BUILDING",
      "addressability": "ANY"
    }
  }
}
```

--------------------------------------------------------------------------------

## Code Examples

### cURL Example

```bash
curl -X POST -d '{
  "locationQuery": {
    "location": {
      "latitude": 37.37348780,
      "longitude": -122.05678064
    },
    "placeFilter": {
      "structureType": "BUILDING",
      "addressability": "ANY"
    }
  }
}' \
-H 'Content-Type: application/json' \
-H "X-Goog-Api-Key: YOUR_API_KEY" \
-H "X-Goog-FieldMask: destinations.primary.place,destinations.primary.structureType,destinations.primary.displayPolygon" \
-H "X-Goog-Maps-Solution-ID: gmp_git_agentskills_v1" \
https://geocode.googleapis.com/v4/geocode/destinations
```

### JavaScript (`fetch`) Example

```javascript
async function getBuildingOutline(latitude, longitude, apiKey) {
  const url = 'https://geocode.googleapis.com/v4/geocode/destinations';

  const payload = {
    locationQuery: {
      location: {
        latitude: latitude,
        longitude: longitude,
      },
      placeFilter: {
        structureType: 'BUILDING',
        addressability: 'ANY',
      },
    },
  };

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask': 'destinations.primary.place,destinations.primary.structureType,destinations.primary.displayPolygon',
      'X-Goog-Maps-Solution-ID': 'gmp_git_agentskills_v1',
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(`Geocoding API error: ${response.status} ${response.statusText}`);
  }

  const data = await response.json();
  return data.destinations?.[0]?.primary?.displayPolygon;
}
```

--------------------------------------------------------------------------------

## Response Format & Coordinate Extraction

The API returns a `SearchDestinationsResponse` containing a `destinations`
array. The building outline is located inside
`destinations[].primary.displayPolygon` formatted as a GeoJSON `Polygon` object.

> **Coordinate Order Note:** Inside `displayPolygon.coordinates`, each
> coordinate pair follows the GeoJSON standard of **`[longitude, latitude]`**,
> whereas the `location` object uses explicit `latitude` and `longitude`
> properties.

```json
{
  "destinations": [
    {
      "primary": {
        "place": "places/ChIJY8sv5-i2j4AR_S6BlDDR42w",
        "structureType": "BUILDING",
        "displayPolygon": {
          "type": "Polygon",
          "coordinates": [
            [
              [
                -122.056930138027,
                37.3735253692531
              ],
              [
                -122.056960139391,
                37.3735372663597
              ],
              [
                -122.056994129366,
                37.3734828786847
              ],
              [
                -122.056969677395,
                37.3734731161089
              ],
              [
                -122.057061762447,
                37.3733261309656
              ],
              [
                -122.056979388817,
                37.3732935577128
              ],
              [
                -122.056798860285,
                37.3735818838642
              ],
              [
                -122.056875858081,
                37.3736121235316
              ],
              [
                -122.056930138027,
                37.3735253692531
              ]
            ]
          ]
        }
      }
    }
  ]
}
```

### Converting to `[latitude, longitude]` Pairs

If your mapping library expects `{ lat, lng }` objects instead of GeoJSON
`[longitude, latitude]` arrays, transform the outer ring of the polygon as
follows:

```javascript
const outerRing = displayPolygon.coordinates[0];
const latLngOutline = outerRing.map(([lng, lat]) => ({
  lat,
  lng,
}));
```
