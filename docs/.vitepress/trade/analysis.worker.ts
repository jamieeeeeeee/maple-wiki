import { sensitivity, valuation } from './analysis.ts'
import type { Scenario } from './model.ts'
import type { Metric } from './optimize.ts'

self.onmessage = ({ data }: MessageEvent<{ scenario: Scenario, metric: Metric }>) => {
  // Post the cheaper valuation first so it is available during the rate sweep.
  self.postMessage({ values: valuation(data.scenario) })
  self.postMessage({ sensitivity: sensitivity(data.scenario, data.metric) })
}
