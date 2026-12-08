# Arm Sim

A browser simulator for the Docking Arm project: write a short Python program that points a two-link robot arm, watch it play back beside a chart of whatever you plot, and save the result as a GIF.

Python runs in the browser through [Pyodide](https://pyodide.org), so there is nothing to install. Your program calls the `arm` module:

```python
import arm

arm.set_angles(17.51, 101.38)          # shoulder, elbow [degrees]
arm.plot("elbow θ2'", 0.069, "°/s")   # a point on the chart
arm.wait(0.5)                          # let half a second pass
```

The full list of functions is under "How to control the arm" on the page, and in [src/arm.py](src/arm.py). The Example menu includes the full docking path with its 1% self-check against the worksheet values.

## Develop

```sh
pnpm install
pnpm dev      # local server
pnpm check    # lint and format check (Biome)
pnpm build    # type-check and build to dist/
```

The site is static, so Vercel deploys it as a Vite project with no extra settings.
