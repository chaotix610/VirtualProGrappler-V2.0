import { diveOutcomeFiles } from "./diveOutcomes";

export interface RunningDiveChain {
  readonly step2: number;
  readonly chainMode: "same-origin" | "rebased";
  readonly rangeCm: 180 | 390;
  readonly clipDrop: boolean;
}

// VPG design: MISSING-1V1-DIVES-SPEC MD-D3. Measured clip origins and ranges from the packet.
export const RUNNING_DIVE_CHAINS_113: ReadonlyMap<number, RunningDiveChain> = new Map([
  [1639, { step2: 16801, chainMode: "same-origin", rangeCm: 180, clipDrop: false }],
  [1640, { step2: 16805, chainMode: "same-origin", rangeCm: 180, clipDrop: true }],
  [1641, { step2: 16793, chainMode: "rebased", rangeCm: 180, clipDrop: true }],
  [1642, { step2: 16795, chainMode: "rebased", rangeCm: 180, clipDrop: true }],
  [1643, { step2: 16797, chainMode: "same-origin", rangeCm: 180, clipDrop: true }],
  [1644, { step2: 16785, chainMode: "rebased", rangeCm: 180, clipDrop: true }],
  [1645, { step2: 16803, chainMode: "same-origin", rangeCm: 180, clipDrop: true }],
  [1646, { step2: 16799, chainMode: "rebased", rangeCm: 180, clipDrop: true }],
  [1647, { step2: 16787, chainMode: "rebased", rangeCm: 390, clipDrop: true }],
  [1648, { step2: 16789, chainMode: "rebased", rangeCm: 390, clipDrop: true }],
  [1649, { step2: 16791, chainMode: "rebased", rangeCm: 180, clipDrop: true }],
]);

export interface ModelADiveParams {
  readonly plantRootToRopeCm: number | null;
  readonly naturalAimCm: number;
  readonly correctionMinCm: number;
  readonly correctionMaxCm: number;
  readonly defaultCorrectionCm: number;
  readonly clipDrop: boolean;
}

// VPG design: MISSING-1V1-DIVES-SPEC MD-D3/MD-D4. Measured rope plants and safe correction bands.
export const MODEL_A_DIVE_PARAMS: ReadonlyMap<number, ModelADiveParams> = new Map([
  [1652, { plantRootToRopeCm: 111.8, naturalAimCm: 265.3, correctionMinCm: -25, correctionMaxCm: 45, defaultCorrectionCm: 0, clipDrop: true }],
  [1653, { plantRootToRopeCm: 111.8, naturalAimCm: 270.3, correctionMinCm: -75, correctionMaxCm: 60, defaultCorrectionCm: 0, clipDrop: true }],
  [1654, { plantRootToRopeCm: 109.9, naturalAimCm: 253.4, correctionMinCm: -50, correctionMaxCm: 25, defaultCorrectionCm: 0, clipDrop: true }],
  [1655, { plantRootToRopeCm: 93.3, naturalAimCm: 281.8, correctionMinCm: -40, correctionMaxCm: 25, defaultCorrectionCm: 0, clipDrop: true }],
  [1665, { plantRootToRopeCm: null, naturalAimCm: 158.5, correctionMinCm: -15, correctionMaxCm: -15, defaultCorrectionCm: -15, clipDrop: true }],
  [1666, { plantRootToRopeCm: null, naturalAimCm: 103.5, correctionMinCm: 55, correctionMaxCm: 95, defaultCorrectionCm: 55, clipDrop: true }],
  [1667, { plantRootToRopeCm: null, naturalAimCm: 93.5, correctionMinCm: 5, correctionMaxCm: 50, defaultCorrectionCm: 5, clipDrop: true }],
  [1668, { plantRootToRopeCm: null, naturalAimCm: 78.5, correctionMinCm: 40, correctionMaxCm: 95, defaultCorrectionCm: 40, clipDrop: true }],
  [1669, { plantRootToRopeCm: 26.8, naturalAimCm: 83.5, correctionMinCm: 65, correctionMaxCm: 100, defaultCorrectionCm: 65, clipDrop: false }],
  [1670, { plantRootToRopeCm: 26.8, naturalAimCm: 118.5, correctionMinCm: -30, correctionMaxCm: 100, defaultCorrectionCm: 0, clipDrop: false }],
  [1671, { plantRootToRopeCm: 25.5, naturalAimCm: 78.5, correctionMinCm: 20, correctionMaxCm: 100, defaultCorrectionCm: 20, clipDrop: false }],
  [1672, { plantRootToRopeCm: 26.8, naturalAimCm: 123.5, correctionMinCm: -100, correctionMaxCm: 100, defaultCorrectionCm: 0, clipDrop: false }],
  [1674, { plantRootToRopeCm: 20, naturalAimCm: 125, correctionMinCm: -50, correctionMaxCm: 75, defaultCorrectionCm: 0, clipDrop: false }],
  [1675, { plantRootToRopeCm: 24, naturalAimCm: 90, correctionMinCm: -75, correctionMaxCm: 75, defaultCorrectionCm: 0, clipDrop: false }],
  [1676, { plantRootToRopeCm: 25.9, naturalAimCm: 110, correctionMinCm: -30, correctionMaxCm: 75, defaultCorrectionCm: 0, clipDrop: false }],
]);

export function diveRequiredFiles(recordId: number, actorFile: number): readonly number[] {
  const chain = RUNNING_DIVE_CHAINS_113.get(recordId);
  return chain ? [actorFile, chain.step2] : [actorFile, ...diveOutcomeFiles(actorFile)];
}
