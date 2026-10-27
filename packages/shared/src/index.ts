/**
 * @treasury/shared
 *
 * Domain vocabulary shared by the backend and the frontend: the set of
 * assets, networks and lifecycle states the product understands, plus the
 * provenance model that lets the UI state, for every figure it renders,
 * whether the number is real, simulated or internally derived.
 */

export * from "./assets.js";
export * from "./networks.js";
export * from "./provenance.js";
export * from "./status.js";
export * from "./dto.js";
