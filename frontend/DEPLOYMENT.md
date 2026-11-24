# HTTPS deployment

The repository includes `.github/workflows/pages.yml`. It publishes the static
frontend on changes merged to `main`, after its tests and production build pass.
It deliberately skips publishing until the current contract address, token address and deployment
block have been configured as repository variables.

A repository administrator must enable **Settings → Pages → Source: GitHub Actions**
and configure these public repository variables under **Settings → Secrets and
variables → Actions → Variables**:

- `VITE_RIDE_ADDRESS`: the new, verified voucher-capable Ride contract, not the old deployment.
- `VITE_RIDE_DEPLOY_BLOCK`: its deployment block.
- `VITE_TOKEN_ADDRESS`: its ERC-20 token (Base Sepolia USDC for the public demo).
- `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`: after the relay's secure setup in `relay/README.md`.

The build fixes `VITE_CHAIN_ID=84532` and uses relative assets, including when
GitHub serves the site below a repository path. No private key, service-role key,
or authenticated RPC URL belongs in these variables or the frontend bundle.

After enabling Pages, run **Actions → Frontend HTTPS → Run workflow**. Record the
actual successful deployment URL in `README.md` and `DEMO.md`. Do not claim a URL
is live before that run succeeds. A failed Supabase service does not block the
on-chain ride lifecycle; its private channels will remain unavailable.

Validate on two real phones: MetaMask in-app wallet connection, HTTPS geolocation,
QR scanning, reconnect after backgrounding, full and partial settlement, withdrawal.
These checks need devices and a funded testnet deployment and are not replaced by
unit tests.
