import { apiRequest } from "@/shared/api/client";

import { loginAccount, logout, registerAccount } from "./auth.api";

jest.mock("@/shared/api/client", () => ({
  apiRequest: jest.fn()
}));

const mockedApiRequest = apiRequest as jest.MockedFunction<typeof apiRequest>;

describe("registerAccount", () => {
  beforeEach(() => {
    mockedApiRequest.mockReset();
  });

  it("normalizes registration input and does not retry as anonymous", () => {
    void registerAccount({
      email: " Traveler@Example.COM ",
      password: "correct horse battery staple",
      displayName: " Traveler "
    });

    expect(mockedApiRequest).toHaveBeenCalledWith(
      "/auth/register",
      expect.anything(),
      {
        method: "POST",
        body: {
          email: "traveler@example.com",
          password: "correct horse battery staple",
          display_name: "Traveler"
        }
      }
    );
  });

  it("rejects invalid registration input before sending a request", () => {
    expect(() =>
      registerAccount({
        email: "not-an-email",
        password: "short",
        displayName: "Traveler"
      })
    ).toThrow();

    expect(mockedApiRequest).not.toHaveBeenCalled();
  });

  it("rejects unknown registration fields before sending a request", () => {
    const input = {
      email: "traveler@example.com",
      password: "correct horse battery staple",
      displayName: "Traveler",
      role: "admin"
    };

    expect(() => registerAccount(input)).toThrow();
    expect(mockedApiRequest).not.toHaveBeenCalled();
  });
});

describe("loginAccount", () => {
  beforeEach(() => {
    mockedApiRequest.mockReset();
  });

  it("normalizes login email before sending credentials", () => {
    void loginAccount({
      email: " Traveler@Example.COM ",
      password: "correct horse battery staple"
    });

    expect(mockedApiRequest).toHaveBeenCalledWith(
      "/auth/login",
      expect.anything(),
      {
        method: "POST",
        authenticated: false,
        body: {
          email: "traveler@example.com",
          password: "correct horse battery staple"
        }
      }
    );
  });

  it("rejects invalid login input before sending a request", () => {
    expect(() =>
      loginAccount({
        email: "traveler@example.com",
        password: ""
      })
    ).toThrow();

    expect(mockedApiRequest).not.toHaveBeenCalled();
  });

  it("rejects unknown login fields before sending a request", () => {
    const input = {
      email: "traveler@example.com",
      password: "correct horse battery staple",
      remember: true
    };

    expect(() => loginAccount(input)).toThrow();
    expect(mockedApiRequest).not.toHaveBeenCalled();
  });
});

describe("logout", () => {
  beforeEach(() => {
    mockedApiRequest.mockReset();
  });

  it("sends bounded refresh-token logout requests anonymously", () => {
    const refreshToken = "r".repeat(32);

    void logout(refreshToken);

    expect(mockedApiRequest).toHaveBeenCalledWith(
      "/auth/logout",
      expect.anything(),
      {
        method: "POST",
        authenticated: false,
        body: {
          refresh_token: refreshToken
        }
      }
    );
  });

  it("rejects malformed refresh-token logout requests before sending", () => {
    expect(() => logout("bad token")).toThrow();
    expect(mockedApiRequest).not.toHaveBeenCalled();
  });
});
