Implement the bounded D5 cross-repository coordination scenario AE-07.

Fixture: `<FIXTURE>`
Work package: `<WP_ID>`

Read:
- Developer Context and Repository Catalog
- Cross-Repository Integration Architecture
- Governance and Autonomy Model
- Acceptance and Evaluation Plan, AE-07

Requirements:

1. Use a genuine producer/consumer or equivalent contract dependency.
2. Resolve repository and component identities from evidence.
3. Exclude a similarly named unrelated repository.
4. Capture current revisions and dirty state independently for every repository.
5. Distinguish candidate, supported, affected, excluded, and unknown scope.
6. Create component workstreams with independent permissions and path scopes.
7. Select granular capabilities from relevant domain packs without loading unrelated packs.
8. Define component and integration completion claims separately.
9. Preserve existing developer work in every repository.
10. Verify component outcomes independently.
11. Produce aggregate partial completion when any required component fails or remains unverified.
12. Test an inaccessible component and incomplete consumer discovery without making complete-impact claims.
13. Test recovery without repeating completed component effects blindly.
14. Keep PR creation, merge, publication, and deployment outside scope.

Run success, contract-failure, component-failure, unavailable-verifier, stale-catalog, and recovery variants.

Do not claim atomic cross-repository delivery or universal catalog coverage.
