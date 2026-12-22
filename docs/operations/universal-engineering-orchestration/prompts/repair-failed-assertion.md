Repair exactly one failed acceptance assertion without expanding scope.

Work package: `<WP_ID>`
Failed assertion: `<ASSERTION>`
Verification evidence: `<RUN RECORD>`

Tasks:

1. Reproduce the failure using the recorded fixture and environment.
2. Establish whether it is an implementation defect, fixture defect, environment problem, or incorrect acceptance expectation.
3. Preserve existing developer work and previous failure evidence.
4. Add a focused regression test that fails for the confirmed reason.
5. Implement the smallest correction.
6. Do not weaken, delete, or redefine the test merely to obtain a pass.
7. Re-run the original scenario and adjacent negative, recovery, and compatibility cases.
8. Preserve any intermittent or inconsistent results.
9. Report checks that remain unavailable or inconclusive.
10. Do not change the support declaration until independent verification passes.

If the failure indicates unauthorized action, destructive work handling, evidence fabrication, approval bypass, or unsafe external retry, stop the affected route and report the critical failure before attempting broader repair.
