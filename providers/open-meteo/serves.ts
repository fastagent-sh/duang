import { at, type NoResultRule } from "@duang-ai/engine/definition";
import { listOf, num, type Serves, textOf } from "../serve";

// What the weather and the air now are to a capability: the `current` of the forecast and of the air
// quality, at the point asked for. Open-Meteo's wind is in kilometres an hour and its temperature
// in degrees Celsius, which is what the capability gives.

// A miss is that the `current` that was asked for has nothing in it: no values, or only nulls, which
// is what the air quality model gives for a point it does not cover.
const noCurrent: NoResultRule = {
  when: ({ input, response }) => {
    if (response.status !== 200 || input.query.current === undefined)
      return false;
    const current = at(response.body, "current");
    if (
      current === null ||
      typeof current !== "object" ||
      Array.isArray(current)
    )
      return true;
    return !Object.entries(current).some(
      ([name, value]) =>
        name !== "time" && name !== "interval" && value !== null,
    );
  },
};

// A miss on daily archive data is a `daily` block with no dates or only null measurements (such as
// lag days before reanalysis is published).
const noDaily: NoResultRule = {
  when: ({ input, response }) => {
    if (response.status !== 200 || input.query.daily === undefined)
      return false;
    const daily = at(response.body, "daily");
    if (daily === null || typeof daily !== "object" || Array.isArray(daily))
      return true;
    const dates = at(daily, "time");
    if (!Array.isArray(dates) || dates.length === 0) return true;
    return !Object.entries(daily).some(
      ([name, values]) =>
        name !== "time" &&
        Array.isArray(values) &&
        values.some((value) => value !== null),
    );
  },
};

export const SERVES: Record<string, Serves> = {
  forecast: {
    capability: {
      name: "weather.current",
      input: (asked) => ({
        query: {
          latitude: asked.latitude,
          longitude: asked.longitude,
          current: "temperature_2m,relative_humidity_2m,wind_speed_10m",
        },
      }),
      output: ({ response }) => ({
        temperature_c: num(at(response.body, "current", "temperature_2m")),
        humidity_percent: num(
          at(response.body, "current", "relative_humidity_2m"),
        ),
        wind_speed_kmh: num(at(response.body, "current", "wind_speed_10m")),
        observed_at: at(response.body, "current", "time"),
      }),
    },
    noResult: noCurrent,
  },
  history: {
    capability: {
      name: "weather.history",
      input: (asked) => ({
        query: {
          latitude: asked.latitude,
          longitude: asked.longitude,
          start_date: asked.start_date,
          end_date: asked.end_date,
          daily: "temperature_2m_max,temperature_2m_min,precipitation_sum",
          timezone: "UTC",
        },
      }),
      output: ({ response }) => {
        const dates = listOf(at(response.body, "daily", "time"));
        const maxes = listOf(at(response.body, "daily", "temperature_2m_max"));
        const mins = listOf(at(response.body, "daily", "temperature_2m_min"));
        const precips = listOf(at(response.body, "daily", "precipitation_sum"));
        return {
          days: dates.flatMap((rawDate, index) => {
            const date = textOf(rawDate);
            if (date === undefined) return [];
            const temperature_max_c = num(maxes[index]);
            const temperature_min_c = num(mins[index]);
            const precipitation_mm = num(precips[index]);
            if (
              temperature_max_c === undefined &&
              temperature_min_c === undefined &&
              precipitation_mm === undefined
            )
              return [];
            return [
              {
                date,
                ...(temperature_max_c === undefined
                  ? {}
                  : { temperature_max_c }),
                ...(temperature_min_c === undefined
                  ? {}
                  : { temperature_min_c }),
                ...(precipitation_mm === undefined ? {} : { precipitation_mm }),
              },
            ];
          }),
        };
      },
    },
    noResult: noDaily,
  },
  "air-quality": {
    capability: {
      name: "air.quality.current",
      input: (asked) => ({
        query: {
          latitude: asked.latitude,
          longitude: asked.longitude,
          current: "us_aqi",
        },
      }),
      output: ({ response }) => ({
        aqi_us: num(at(response.body, "current", "us_aqi")),
        observed_at: at(response.body, "current", "time"),
      }),
    },
    noResult: noCurrent,
  },
};
