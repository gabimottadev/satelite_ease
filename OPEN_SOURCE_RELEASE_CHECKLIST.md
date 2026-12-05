# Open-source release checklist

Complete before changing repository visibility.

- [ ] Confirm ownership and permission to license all original code, including prior contributions.
- [x] Add MIT license for original project code; third-party content remains separately licensed.
- [ ] Confirm all copyright and third-party redistribution rights.
- [ ] Scan the entire Git history, branches and tags for secrets, personal data, internal URLs and proprietary material (for example with Gitleaks).
- [ ] Rotate any exposed credentials and remediate history before publication.
- [ ] Verify external data and image redistribution rights, including NASA imagery and camera catalog references.
- [ ] Review privacy, provider terms and security of the public-data modules.
- [ ] Run npm ci, npm test and npm run build in a clean environment.
- [ ] Enable private vulnerability reporting and review repository access and branch protection.
- [ ] Publish only after completing the checks above.

Keep package.json private:true to prevent accidental npm publication; this does not prevent a public GitHub repository.
