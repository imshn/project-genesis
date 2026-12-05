# Numerical methods (`@genesis/mathematics`)

| Area | Method | Error / property | Tests |
| --- | --- | --- | --- |
| RNG | xoshiro128** seeded by cyrb128 + SplitMix32; named forks | period 2¹²⁸−1; 32-bit integer ops ⇒ identical on every JS engine | uniformity, determinism, restore |
| Normal | Marsaglia polar | exact | mean/σ |
| Poisson | Knuth (λ<30), PTRS (Hörmann 1993) | exact | mean ≈ variance |
| Monte Carlo | plain, with Welford variance | reports standard error | π/4 within 4σ |
| Summation | Neumaier compensated | O(ε) independent of n | catastrophic cancellation case |
| Differentiation | central difference, Richardson | O(h²), O(h⁴) | order check |
| Quadrature | trapezoid, Simpson, adaptive Simpson (relative tolerance), Gauss–Legendre 7-pt | O(h²), O(h⁴), adaptive, exact to degree 13 | convergence orders |
| ODE | Euler, RK4, semi-implicit Euler, velocity Verlet, Dormand–Prince 5(4) adaptive | 1st, 4th, symplectic 1st/2nd, embedded error control | convergence orders, energy drift, stiffness |
| Stability | amplification factor R(z) for y′ = λy | Euler, RK4, implicit Euler | stability boundaries |
| Roots | bisection, Brent | guaranteed bracketing | √2 |
| Linear algebra | LU with partial pivoting, inverse, determinant; Jacobi eigen; analytic 3×3 symmetric eigenvalues | | A·A⁻¹ = I, Av = λv |
| Rotations | quaternions, slerp | | vs matrix form |
| FFT | iterative radix-2 Cooley–Tukey, 1-D and 3-D | O(n log n) | vs direct DFT, Parseval |
| Precision | ulp, lost-increment detection | | clock precision diagnostic |

Planned with later milestones: spatial partitioning (octree, uniform grid), nearest-neighbour queries, Voronoi,
mesh generation, gradient optimisation, genetic algorithms, PDE solvers (heat, diffusion, shallow water).
