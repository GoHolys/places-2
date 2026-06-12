import { userSavedPlacesQueryKey } from "./saved.queries";

describe("userSavedPlacesQueryKey", () => {
  it("scopes saved places by user id", () => {
    expect(userSavedPlacesQueryKey("guest-user")).not.toEqual(
      userSavedPlacesQueryKey("account-user")
    );
  });
});
