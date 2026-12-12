Feature: Dashboard acceptance

  Scenario: Successful flow
    Given the system is initialized and ready
    When valid parameters are provided
    Then the action should succeed completely

  Scenario: Validation rejection
    Given the system is initialized and ready
    When an invalid parameter is provided
    Then the request should be rejected with an error
