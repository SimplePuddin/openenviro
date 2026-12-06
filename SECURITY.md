# Security and responsible disclosure

OpenEnviro is alpha software for local engineering education and screening. The current main branch is the primary target for fixes; old alpha releases may not receive backports.

For a security vulnerability, use GitHub's private vulnerability reporting in the repository Security tab if available. If it is not enabled, request a private communication channel from the maintainer without disclosing exploit details publicly. Do not attach secrets, personal records or private scenario data to public issues.

Include the affected commit/version, environment, impact and a minimal safe reproduction. For data import vulnerabilities, use synthetic files. Please avoid testing against other users' data or systems.

The web application stores scenarios locally; users should protect their own browser/device and backups. Offline operation and automated security checks do not guarantee absence of vulnerabilities.
