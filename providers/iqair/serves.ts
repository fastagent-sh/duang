import { at, filled, type NoResultRule } from "@duang-ai/engine/definition";
import { num, type Serves } from "../serve";

// What the air now is to a capability: the reading of the city nearest to the point asked for, which
// is what IQAir answers to coordinates, and that the free plan has. A point it has no city for is a
// 404 (`city_not_found`), and a reading with no `current` is no answer. The weather of the same
// reading is not served, since an operation serves one capability and the air is IQAir's own.

const noReading: NoResultRule = {
  when: ({ response }) =>
    response.status === 404 ||
    (response.status === 200 && !filled(at(response.body, "data", "current"))),
};

export const SERVES: Record<string, Serves> = {
  "get-nearest-city": {
    capability: {
      name: "air.quality.current",
      input: (asked) => ({
        query: { lat: asked.latitude, lon: asked.longitude },
      }),
      output: ({ response }) => ({
        aqi_us: num(at(response.body, "data", "current", "pollution", "aqius")),
        observed_at: at(response.body, "data", "current", "pollution", "ts"),
      }),
    },
    noResult: noReading,
  },
};
