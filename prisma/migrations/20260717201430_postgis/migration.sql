-- Bounding-box queries use latitude/longitude; no PostGIS extension required.
CREATE INDEX IF NOT EXISTS listing_lat_lng_idx ON listing (latitude, longitude);
