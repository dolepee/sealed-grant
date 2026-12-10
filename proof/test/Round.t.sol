// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;
import "../src/Round.sol";
interface Vm {function prank(address) external;function warp(uint256) external;function chainId(uint256) external;function expectRevert() external;}
contract SixDecimalMock is Cash {
    mapping(address=>uint256) public balanceOf;mapping(address=>mapping(address=>uint256)) public allowance;
    constructor(address who,uint256 amount){balanceOf[who]=amount;}
    function approve(address to,uint256 n)external {allowance[msg.sender][to]=n;}
    function transfer(address to,uint256 amount)external returns(bool){balanceOf[msg.sender]-=amount;balanceOf[to]+=amount;return true;}
    function transferFrom(address from,address to,uint256 amount)external returns(bool){allowance[from][msg.sender]-=amount;balanceOf[from]-=amount;balanceOf[to]+=amount;return true;}
}
contract RoundTest{
    Vm constant vm=Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    address constant A=address(0xA1);address constant B=address(0xB2);address constant stranger=address(0xF3);uint256 constant U=1e6;
    bytes32 constant sa=keccak256("fixed test salt A");bytes32 constant sb=keccak256("fixed test salt B");bytes32 constant ba=keccak256("placeholder A");bytes32 constant bb=keccak256("placeholder B");bytes32 constant terms=keccak256("common scope");
    SixDecimalMock t;Round r;uint64[4] ts;
    function setUp() public{vm.warp(1000);ts=[uint64(1100),uint64(1120),uint64(1400),uint64(34683004)];t=new SixDecimalMock(address(this),100*U);r=new Round(t,A,B,ts,terms,100*U);t.approve(address(r),100*U);r.fund();}
    function reg(address a,uint256 n,bytes32 salt,bytes32 blob) internal {bytes32 c=r.digest(a,a,n*U,salt);vm.prank(a);r.register(c,blob,keccak256(abi.encode(blob)));}
    function two(uint256 x,uint256 y) internal {reg(A,x,sa,ba);reg(B,y,sb,bb);vm.warp(1120);}
    function op(address a,uint256 n,bytes32 salt,bytes32 blob) internal {vm.prank(stranger);r.open(a,a,n*U,salt,blob);}
    function finish() internal {vm.prank(stranger);r.finish();}
    function testCheaperWinsOnceThirdPartyOpensExpensiveFirst() public {two(80,100);op(B,100,sb,bb);vm.expectRevert();finish();require(t.balanceOf(B)==0&&t.balanceOf(address(r))==100*U);op(A,80,sa,ba);finish();require(t.balanceOf(A)==80*U&&t.balanceOf(B)==0&&t.balanceOf(stranger)==0&&t.balanceOf(address(this))==20*U&&t.balanceOf(address(r))==0);vm.expectRevert();finish();}
    function testMalformedOrUnavailableLowerOfferRequiresFullRefund() public {two(80,100);op(B,100,sb,bb);vm.warp(1400);vm.expectRevert();op(A,80,sa,ba);finish();require(t.balanceOf(address(this))==100*U&&t.balanceOf(B)==0);vm.expectRevert();finish();}
    function testWrongPayeeAmountSaltAndRefReject() public {two(80,100);vm.expectRevert();r.open(A,stranger,80*U,sa,ba);vm.expectRevert();op(A,79,sa,ba);vm.expectRevert();op(A,80,sb,ba);vm.expectRevert();op(A,80,sa,bb);op(A,80,sa,ba);vm.expectRevert();op(A,80,sa,ba);}
    function testWrongChainCommitmentDoesNotOpen()public{two(80,100);uint id=block.chainid;vm.chainId(id+1);vm.expectRevert();op(A,80,sa,ba);vm.chainId(id);op(A,80,sa,ba);}
    function testContractAndScopeAndRoundChangeDigest()public{Round other=new Round(t,A,B,ts,terms,100*U);bytes32 c=r.digest(A,A,80*U,sa);require(c!=other.digest(A,A,80*U,sa));bytes32 tag=keccak256("SealedGrantBids.v2");require(c!=keccak256(abi.encode(tag,block.chainid,address(r),terms,ts[3]+1,A,A,80*U,sa)));require(c!=keccak256(abi.encode(tag,block.chainid,address(r),bytes32(0),ts[3],A,A,80*U,sa)));}
    function testWrongBidderOrOverwriteRefused()public {bytes32 c=r.digest(A,A,80*U,sa);vm.expectRevert();vm.prank(stranger);r.register(c,ba,keccak256(abi.encode(ba)));reg(A,80,sa,ba);vm.expectRevert();vm.prank(A);r.register(c,bb,keccak256(abi.encode(bb)));vm.prank(B);r.register(c,ba,keccak256(abi.encode(ba)));vm.warp(1120);vm.expectRevert();op(B,80,sa,ba);}
    function testCutoffGapAndOpenBoundaries()public {reg(A,80,sa,ba);vm.warp(1100);vm.expectRevert();vm.prank(B);r.register(bytes32(uint256(1)),bb,keccak256(abi.encode(bb)));vm.warp(1119);vm.expectRevert();op(A,80,sa,ba);vm.expectRevert();finish();vm.warp(1120);op(A,80,sa,ba);vm.expectRevert();finish();}
    function testTieUsesPredeclaredPriorityNotOpeningOrder()public{two(90,90);op(B,90,sb,bb);op(A,90,sa,ba);finish();require(t.balanceOf(A)==90*U&&t.balanceOf(B)==0&&t.balanceOf(address(this))==10*U);}
    function testBothOpenedBeforeExpiryCanSettleLater()public{two(80,100);op(A,80,sa,ba);op(B,100,sb,bb);vm.warp(1401);finish();require(t.balanceOf(A)==80*U);}
    function testNoRegistrationRefundsNoOnePaid()public{vm.warp(1400);finish();require(t.balanceOf(address(this))==100*U);}
    function testUnopenableCommitmentCostsRefundNotAWin() public {
        reg(B,100,sb,bb);bytes32 garbage=keccak256("not the submitted bid");vm.prank(A);r.register(garbage,ba,keccak256(abi.encode(ba)));
        vm.warp(1120);op(B,100,sb,bb);vm.expectRevert();op(A,80,sa,ba);vm.expectRevert();finish();vm.warp(1400);finish();
        require(t.balanceOf(address(this))==100*U && t.balanceOf(address(r))==0 && t.balanceOf(B)==0);
    }
    function testFuzzSettlementConservesFundsAndNeverPaysRunner(uint32 p,uint32 q,bool flip) public {
        uint256 x=1+(uint256(p)%100);uint256 y=1+(uint256(q)%100);
        two(x,y);if(flip){op(A,x,sa,ba);op(B,y,sb,bb);}else{op(B,y,sb,bb);op(A,x,sa,ba);}
        finish();uint256 won=(x<=y?x:y)*U;
        require(t.balanceOf(A)==(x<=y?won:0)&&t.balanceOf(B)==(y<x?won:0)&&t.balanceOf(stranger)==0&&t.balanceOf(address(this))==100*U-won&&t.balanceOf(address(r))==0);
    }
    function testDiscoverReversibleLocatorAndIndependentByteDigest() public {
        bytes32 sha=sha256("ciphertext bytes only"); bytes32 c=r.digest(A,A,80000,sa);
        vm.prank(A);r.register(c,ba,sha);(bytes32 d,bytes32 id,bytes32 recordedSha,uint256 amount)=r.entries(A);
        require(d==c && id==ba && recordedSha==sha && id!=sha && amount==0);
    }
}