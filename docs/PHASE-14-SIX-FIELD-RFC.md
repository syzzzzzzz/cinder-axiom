# Phase 14: Six coupled fields

14.0 extends the registry and checkpoint envelope; it does **not** enable an
electromagnetic solver. Phase 13 ends at `fa0f85e` and is frozen. The previously
published hydraulic and wind/rigid changes are retained as parents rather than
rewriting main. They are not substitutes for this RFC's new acceptance tests.

## Grid and solve contract

- Fine grid: retain material IDs, temperature, phase enthalpy, moisture, charge,
  combustion, and rasterized rigid cells. Coarse grid: stride 4, pitch and height
  ceil-divided by 4. Use face-centered fluxes, contiguous typed lanes for state,
  and a single explicit edge owner for each face.
- Plan a separate dependency-free `crates/field-solver` with scalar WASM and a TS
  reference. Do not alter `crates/thermal`, change its selection policy, or
  share its buffer with an allocation that can invalidate resident JS views.
- Shared ABI: dimensions/stride, field and RHS, positive face conductances,
  Dirichlet mask and value, active cell mask, iteration limit, relaxation
  factor. Solve div(k grad(u)) = rhs on a two-color checkerboard, ascending
  index within a color, red first. Return completed sweeps and max residual.
  Zero-degree cells cannot inject flux. Ground one index of each pure-Neumann
  connected domain; remove incompatible mean sources before projection.
- Coarse conductances sum fine conductive paths in parallel, each path's series
  resistance is the sum of its fine resistances. An insulating cut inside a
  tile requires separate components, not just edge weights. No coarse averaging
  may short across a one-pixel dielectric.
- Pressure connects only fine-face-connected liquid. Use atmospheric surface
  references, density head and bounded conservative packet transfers. Preserve
  paired equal-and-opposite fluxes; no material creation on pressure relaxation.
- Optimize inactivity by source counts maintained on material/topology changes.
  Disabled or quiescent electromagnetic scenes take zero solver sweeps; stop
  revisiting dead residual lanes once zeroed. In particular do not use heat
  writes as a polling mechanism. No wall clock input to simulation.

## Tick and coupling units

1. Apply tick/sequence-ordered commands, then liquid pressure/CA.
2. Project airflow with blocked solid faces; apply bounded aerodynamic impulse.
3. Solve electric potential and 2.5D magnetic field, accumulate signed flux,
   compute induction and forces. In-plane field uses a shared discrete curl of
   Az; centered derivative stencils must commute on interior cells.
4. Inject optically witnessed and electrical thermal doses into the existing
   thermal budget, then apply transport and phase changes.
5. Step deterministic electrochemical interface balances and chemistry. Write
   in/out and per-species deltas to the closed control-volume ledger.
6. Integrate rigid motion, torque and contact using the same fine footprint.
   Publish ordered events after physics, not from renderer/audio callbacks.

All thresholds below are **solver units**, not equipment ratings or SI
calibration. Coefficients are initial design parameters, not measured results:
dt = 1 tick, each coarse cell area = 16 fine units, liquid gravity head gain =
1, relative magnetic permeability scale = 1, initial SOR omega = 1.0. Provisional
dose gains are Joule 0.05 and eddy 0.05, combined per-cell dose capped at 4 units
per tick. Initial force gains are 0.04 for magnetic gradient and 0.05 for Lorentz.
Reactants receive charge in units of signed face flux times tick; apply whole
parcel conversions only, preserving fractional charge for subsequent ticks.
Report final calibration and bounds with the corresponding experiments.

## Registry and persistence

`sigma` is distinct from legacy spark traversal. `chiM` and `remanence` are
independent. Nonmagnetic tuples and electrode-free defaults are explicit;
graphite has no sacrificial metal half-cell potential. IRON and BRINE alias the
old METAL and SALTWATER IDs. Controls, source values and per-instance
polarization are solver state, not new material IDs for each direction.

PHS3 retains SHA-256 framing, graph sections and material IDs 0–48. Section
`0x5310` is the optional legacy/required-new field directory; row entries are
little-endian (section ID, owner version, byte length). Reserved payload IDs:
`0x5311` pressure, `0x5312` electric, `0x5313` magnetic/history, `0x5314` eddy,
`0x5315` Faraday, `0x5316` momentum/debt. In 14.0 no solver payload is produced or accepted. Later
owners must construct and validate their lanes on a private restore, including
finite values, active flags, per-face charge, previous Bz and dimensional
bounds, before publishing. Unknown or orphaned data is rejected. Previously
supported profile-3 files without the manifest can migrate just the known
49-entry diagnostic count lane; no broader schema repair or seed replay.

## Acceptance order

14.0 data/envelope, 14.1 shared pressure and ledger, 14.2 wind and rigid coupling,
14.3 circuit and EM, 14.4 electrochemistry with independent-process resume,
14.5 probes and CLI. Record measured controls and limits in the delivery log.
Never claim the lab shows absolute SI observables or Windows hardware FPS from
a Linux/software run.
