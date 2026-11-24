// Generated from Ride's artifact by scripts/abi.mjs; do not edit.
export const rideAbi = [
  {
    "inputs": [
      {
        "internalType": "contract IERC20",
        "name": "token_",
        "type": "address"
      },
      {
        "components": [
          {
            "internalType": "address",
            "name": "treasury",
            "type": "address"
          },
          {
            "internalType": "uint16",
            "name": "feeBps",
            "type": "uint16"
          },
          {
            "internalType": "uint16",
            "name": "trancheBps",
            "type": "uint16"
          },
          {
            "internalType": "uint256",
            "name": "minDriverNet",
            "type": "uint256"
          },
          {
            "internalType": "uint256",
            "name": "driverBond",
            "type": "uint256"
          },
          {
            "internalType": "uint256",
            "name": "cancelFee",
            "type": "uint256"
          },
          {
            "internalType": "uint256",
            "name": "waitFeePerMinute",
            "type": "uint256"
          },
          {
            "internalType": "uint32",
            "name": "acceptWindow",
            "type": "uint32"
          },
          {
            "internalType": "uint32",
            "name": "freeCancelWindow",
            "type": "uint32"
          },
          {
            "internalType": "uint32",
            "name": "freeWait",
            "type": "uint32"
          },
          {
            "internalType": "uint32",
            "name": "noShowWait",
            "type": "uint32"
          },
          {
            "internalType": "uint32",
            "name": "challengeWindow",
            "type": "uint32"
          },
          {
            "internalType": "uint32",
            "name": "maxRideDuration",
            "type": "uint32"
          },
          {
            "internalType": "uint32",
            "name": "maxEta",
            "type": "uint32"
          }
        ],
        "internalType": "struct Ride.Config",
        "name": "config_",
        "type": "tuple"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "constructor"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "amount",
        "type": "uint256"
      },
      {
        "internalType": "uint256",
        "name": "fare",
        "type": "uint256"
      }
    ],
    "name": "AmountAboveFare",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "BadPickupSecret",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "uint16",
        "name": "trancheBps",
        "type": "uint16"
      }
    ],
    "name": "BadTranche",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "BadVoucher",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "uint32",
        "name": "eta",
        "type": "uint32"
      },
      {
        "internalType": "uint32",
        "name": "maximum",
        "type": "uint32"
      }
    ],
    "name": "EtaTooLong",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "uint16",
        "name": "feeBps",
        "type": "uint16"
      }
    ],
    "name": "FeeTooHigh",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "InvalidShortString",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "driverNet",
        "type": "uint256"
      },
      {
        "internalType": "uint256",
        "name": "fare",
        "type": "uint256"
      }
    ],
    "name": "NetAboveFare",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "driverNet",
        "type": "uint256"
      },
      {
        "internalType": "uint256",
        "name": "minimum",
        "type": "uint256"
      }
    ],
    "name": "NetBelowMinimum",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "caller",
        "type": "address"
      }
    ],
    "name": "NotDriver",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "NotImplemented",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "caller",
        "type": "address"
      }
    ],
    "name": "NotPassenger",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "NothingOwed",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "PassengerCannotAccept",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "ReentrancyGuardReentrantCall",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "token",
        "type": "address"
      }
    ],
    "name": "SafeERC20FailedOperation",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "string",
        "name": "str",
        "type": "string"
      }
    ],
    "name": "StringTooLong",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "uint64",
        "name": "availableAt",
        "type": "uint64"
      }
    ],
    "name": "TooEarly",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "uint64",
        "name": "deadline",
        "type": "uint64"
      }
    ],
    "name": "TooLate",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "enum Ride.ClaimKind",
        "name": "expected",
        "type": "uint8"
      },
      {
        "internalType": "enum Ride.ClaimKind",
        "name": "actual",
        "type": "uint8"
      }
    ],
    "name": "WrongClaim",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "enum Ride.Status",
        "name": "expected",
        "type": "uint8"
      },
      {
        "internalType": "enum Ride.Status",
        "name": "actual",
        "type": "uint8"
      }
    ],
    "name": "WrongStatus",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "ZeroAddress",
    "type": "error"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint256",
        "name": "rideId",
        "type": "uint256"
      },
      {
        "indexed": false,
        "internalType": "enum Ride.ClaimKind",
        "name": "kind",
        "type": "uint8"
      }
    ],
    "name": "Claimed",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint256",
        "name": "rideId",
        "type": "uint256"
      },
      {
        "indexed": false,
        "internalType": "uint64",
        "name": "arrivedAt",
        "type": "uint64"
      }
    ],
    "name": "DriverArrived",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [],
    "name": "EIP712DomainChanged",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint256",
        "name": "rideId",
        "type": "uint256"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "driver",
        "type": "address"
      },
      {
        "indexed": false,
        "internalType": "uint64",
        "name": "arriveDeadline",
        "type": "uint64"
      }
    ],
    "name": "RideAccepted",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint256",
        "name": "rideId",
        "type": "uint256"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "by",
        "type": "address"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "toDriver",
        "type": "uint256"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "refund",
        "type": "uint256"
      }
    ],
    "name": "RideCancelled",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint256",
        "name": "rideId",
        "type": "uint256"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "toDriver",
        "type": "uint256"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "fee",
        "type": "uint256"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "refund",
        "type": "uint256"
      }
    ],
    "name": "RideCompleted",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint256",
        "name": "rideId",
        "type": "uint256"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "passenger",
        "type": "address"
      },
      {
        "indexed": true,
        "internalType": "bytes5",
        "name": "pickupZone",
        "type": "bytes5"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "fare",
        "type": "uint256"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "driverNet",
        "type": "uint256"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "maxWaitFee",
        "type": "uint256"
      },
      {
        "indexed": false,
        "internalType": "uint32",
        "name": "distance",
        "type": "uint32"
      },
      {
        "indexed": false,
        "internalType": "address",
        "name": "voucherKey",
        "type": "address"
      }
    ],
    "name": "RideRequested",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint256",
        "name": "rideId",
        "type": "uint256"
      },
      {
        "indexed": false,
        "internalType": "uint64",
        "name": "startedAt",
        "type": "uint64"
      }
    ],
    "name": "RideStarted",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "address",
        "name": "account",
        "type": "address"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "amount",
        "type": "uint256"
      }
    ],
    "name": "Withdrawn",
    "type": "event"
  },
  {
    "inputs": [],
    "name": "BURN",
    "outputs": [
      {
        "internalType": "address",
        "name": "",
        "type": "address"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "MAX_FEE_BPS",
    "outputs": [
      {
        "internalType": "uint16",
        "name": "",
        "type": "uint16"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "VOUCHER_TYPEHASH",
    "outputs": [
      {
        "internalType": "bytes32",
        "name": "",
        "type": "bytes32"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "rideId",
        "type": "uint256"
      }
    ],
    "name": "abandon",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "rideId",
        "type": "uint256"
      },
      {
        "internalType": "uint32",
        "name": "eta",
        "type": "uint32"
      }
    ],
    "name": "acceptRide",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "rideId",
        "type": "uint256"
      }
    ],
    "name": "cancel",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "rideId",
        "type": "uint256"
      }
    ],
    "name": "claimNoShow",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "rideId",
        "type": "uint256"
      }
    ],
    "name": "confirmDropoff",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "rideId",
        "type": "uint256"
      }
    ],
    "name": "contestNoShow",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "rideId",
        "type": "uint256"
      }
    ],
    "name": "driverLate",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "eip712Domain",
    "outputs": [
      {
        "internalType": "bytes1",
        "name": "fields",
        "type": "bytes1"
      },
      {
        "internalType": "string",
        "name": "name",
        "type": "string"
      },
      {
        "internalType": "string",
        "name": "version",
        "type": "string"
      },
      {
        "internalType": "uint256",
        "name": "chainId",
        "type": "uint256"
      },
      {
        "internalType": "address",
        "name": "verifyingContract",
        "type": "address"
      },
      {
        "internalType": "bytes32",
        "name": "salt",
        "type": "bytes32"
      },
      {
        "internalType": "uint256[]",
        "name": "extensions",
        "type": "uint256[]"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "rideId",
        "type": "uint256"
      }
    ],
    "name": "expire",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "rideId",
        "type": "uint256"
      }
    ],
    "name": "finalize",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "getConfig",
    "outputs": [
      {
        "components": [
          {
            "internalType": "address",
            "name": "treasury",
            "type": "address"
          },
          {
            "internalType": "uint16",
            "name": "feeBps",
            "type": "uint16"
          },
          {
            "internalType": "uint16",
            "name": "trancheBps",
            "type": "uint16"
          },
          {
            "internalType": "uint256",
            "name": "minDriverNet",
            "type": "uint256"
          },
          {
            "internalType": "uint256",
            "name": "driverBond",
            "type": "uint256"
          },
          {
            "internalType": "uint256",
            "name": "cancelFee",
            "type": "uint256"
          },
          {
            "internalType": "uint256",
            "name": "waitFeePerMinute",
            "type": "uint256"
          },
          {
            "internalType": "uint32",
            "name": "acceptWindow",
            "type": "uint32"
          },
          {
            "internalType": "uint32",
            "name": "freeCancelWindow",
            "type": "uint32"
          },
          {
            "internalType": "uint32",
            "name": "freeWait",
            "type": "uint32"
          },
          {
            "internalType": "uint32",
            "name": "noShowWait",
            "type": "uint32"
          },
          {
            "internalType": "uint32",
            "name": "challengeWindow",
            "type": "uint32"
          },
          {
            "internalType": "uint32",
            "name": "maxRideDuration",
            "type": "uint32"
          },
          {
            "internalType": "uint32",
            "name": "maxEta",
            "type": "uint32"
          }
        ],
        "internalType": "struct Ride.Config",
        "name": "",
        "type": "tuple"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "rideId",
        "type": "uint256"
      }
    ],
    "name": "getRide",
    "outputs": [
      {
        "components": [
          {
            "internalType": "address",
            "name": "passenger",
            "type": "address"
          },
          {
            "internalType": "bytes5",
            "name": "pickupZone",
            "type": "bytes5"
          },
          {
            "internalType": "address",
            "name": "driver",
            "type": "address"
          },
          {
            "internalType": "enum Ride.Status",
            "name": "status",
            "type": "uint8"
          },
          {
            "internalType": "enum Ride.ClaimKind",
            "name": "claim",
            "type": "uint8"
          },
          {
            "internalType": "uint64",
            "name": "acceptedAt",
            "type": "uint64"
          },
          {
            "internalType": "uint256",
            "name": "fare",
            "type": "uint256"
          },
          {
            "internalType": "uint256",
            "name": "driverNet",
            "type": "uint256"
          },
          {
            "internalType": "uint256",
            "name": "maxWaitFee",
            "type": "uint256"
          },
          {
            "internalType": "uint256",
            "name": "waitFee",
            "type": "uint256"
          },
          {
            "internalType": "bytes32",
            "name": "pickupCommit",
            "type": "bytes32"
          },
          {
            "internalType": "address",
            "name": "voucherKey",
            "type": "address"
          },
          {
            "internalType": "uint64",
            "name": "requestedAt",
            "type": "uint64"
          },
          {
            "internalType": "uint32",
            "name": "distance",
            "type": "uint32"
          },
          {
            "internalType": "uint64",
            "name": "arriveDeadline",
            "type": "uint64"
          },
          {
            "internalType": "uint64",
            "name": "arrivedAt",
            "type": "uint64"
          },
          {
            "internalType": "uint64",
            "name": "startedAt",
            "type": "uint64"
          },
          {
            "internalType": "uint64",
            "name": "claimedAt",
            "type": "uint64"
          }
        ],
        "internalType": "struct Ride.RideData",
        "name": "",
        "type": "tuple"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "rideId",
        "type": "uint256"
      }
    ],
    "name": "markArrived",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "account",
        "type": "address"
      }
    ],
    "name": "owed",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "fare",
        "type": "uint256"
      },
      {
        "internalType": "uint256",
        "name": "driverNet",
        "type": "uint256"
      },
      {
        "internalType": "uint256",
        "name": "maxWaitFee",
        "type": "uint256"
      },
      {
        "internalType": "bytes32",
        "name": "pickupCommit",
        "type": "bytes32"
      },
      {
        "internalType": "bytes5",
        "name": "pickupZone",
        "type": "bytes5"
      },
      {
        "internalType": "uint32",
        "name": "distance",
        "type": "uint32"
      },
      {
        "internalType": "address",
        "name": "voucherKey",
        "type": "address"
      }
    ],
    "name": "requestRide",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "rideId",
        "type": "uint256"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "rideCount",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "rideId",
        "type": "uint256"
      },
      {
        "internalType": "uint256",
        "name": "amount",
        "type": "uint256"
      },
      {
        "internalType": "bytes",
        "name": "signature",
        "type": "bytes"
      }
    ],
    "name": "settle",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "rideId",
        "type": "uint256"
      },
      {
        "internalType": "bytes32",
        "name": "pickupSecret",
        "type": "bytes32"
      }
    ],
    "name": "startRide",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "token",
    "outputs": [
      {
        "internalType": "contract IERC20",
        "name": "",
        "type": "address"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "withdraw",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  }
] as const;
