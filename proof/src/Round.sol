// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;
interface Cash {function transfer(address,uint256) external returns(bool); function transferFrom(address,address,uint256) external returns(bool);}
contract Round {
    Cash public immutable token;
    address public immutable sponsor; address public immutable A; address public immutable B;
    uint64 public immutable cutoff; uint64 public immutable openAt; uint64 public immutable expiry;
    uint64 public immutable beaconRound; bytes32 public immutable scope;
    uint256 public immutable budget; bool public funded; bool public done;
    struct Entry {bytes32 digest; bytes32 blob; bytes32 ciphertextSha256; uint256 opened;}
    mapping(address=>Entry) public entries;
    event Registered(address indexed bidder,bytes32 walrusId,bytes32 ciphertextSha256,bytes32 commitment); event Paid(address indexed winner,uint256 amount); event Refunded(uint256 amount);
    constructor(Cash t,address a,address b,uint64[4] memory times,bytes32 s,uint256 cap){
        require(a!=b && a!=address(0) && b!=address(0) && times[0]>block.timestamp && times[1]>times[0] && times[2]>times[1] && times[3]!=0 && s!=0 && cap>0);
        token=t; sponsor=msg.sender; A=a; B=b; cutoff=times[0]; openAt=times[1]; expiry=times[2]; beaconRound=times[3]; scope=s;budget=cap;
    }
    function fund() external {require(msg.sender==sponsor&&!funded&&block.timestamp<cutoff);funded=true;require(token.transferFrom(sponsor,address(this),budget));}
    function digest(address bidder,address payee,uint256 amt,bytes32 salt) public view returns(bytes32){
        return keccak256(abi.encode(keccak256("SealedGrantBids.v2"),block.chainid,address(this),scope,beaconRound,bidder,payee,amt,salt));
    }
    function register(bytes32 commitment,bytes32 blob,bytes32 ciphertextSha256) external {
        require(funded&&block.timestamp<cutoff&&(msg.sender==A||msg.sender==B)&&entries[msg.sender].digest==0&&commitment!=0&&blob!=0&&ciphertextSha256!=0);
        entries[msg.sender]=Entry(commitment,blob,ciphertextSha256,0);emit Registered(msg.sender,blob,ciphertextSha256,commitment);
    }
    function open(address bidder,address payee,uint256 amt,bytes32 salt,bytes32 blob) external {
        require(block.timestamp>=openAt&&block.timestamp<expiry&&!done&&funded&&amt>0&&amt<=budget&&payee==bidder);
        Entry storage e=entries[bidder];
        require(e.blob==blob&&e.opened==0&&e.digest==digest(bidder,payee,amt,salt));
        e.opened=amt;
    }
    function finish() external {
        require(block.timestamp>=openAt&&funded&&!done);
        uint256 x=entries[A].opened; uint256 y=entries[B].opened;
        if(x==0||y==0){require(block.timestamp>=expiry);done=true;require(token.transfer(sponsor,budget));emit Refunded(budget);return;}
        // Disclosed deterministic tie priority is roster A; never caller or opening order.
        address w=x<=y?A:B;uint256 price=x<=y?x:y;done=true;
        require(token.transfer(w,price));if(price<budget){require(token.transfer(sponsor,budget-price));}emit Paid(w,price);
    }
}
