// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;
import {Round} from "../src/Round.sol";
import {Vm,SixDecimalMock} from "./Round.t.sol";

contract UnopenedLowerTest {
    Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    address constant A = address(0xA1);
    address constant B = address(0xB2);
    address constant observer = address(0xF3);
    uint256 constant budget = 100_000; // 0.10 six-decimal mock USDC
    uint256 constant cheap = 80_000;
    uint64 constant beacon = 34_684_132;
    uint64 constant opens = 1_692_803_367 + (beacon - 1) * 3;
    uint64 constant cutoff = opens - 180;
    uint64 constant expiry = opens + 420;
    bytes32 constant saltA = keccak256("synthetic salt A");
    bytes32 constant saltB = keccak256("synthetic salt B");
    bytes32 constant refA = keccak256("synthetic locator A");
    bytes32 constant refB = keccak256("synthetic locator B");
    Round r;
    SixDecimalMock cash;

    function setUp() public {
        vm.chainId(5042002);
        vm.warp(cutoff - 120);
        cash = new SixDecimalMock(address(this), budget);
        uint64[4] memory times = [cutoff, opens, expiry, beacon];
        r = new Round(cash, A, B, times, keccak256("fixed fixture scope"), budget);
        cash.approve(address(r), budget);
        r.fund();
        vm.warp(cutoff - 1);
        bytes32 a = r.digest(A,A,cheap,saltA);
        bytes32 b = r.digest(B,B,budget,saltB);
        bytes32 hA=sha256("synthetic A"); bytes32 hB=sha256("synthetic B");
        vm.prank(A); r.register(a,refA,hA);
        vm.prank(B); r.register(b,refB,hB);
        (bytes32 da,,,uint256 x) = r.entries(A);
        (bytes32 db,,,uint256 y) = r.entries(B);
        require(da == a && db == b && x == 0 && y == 0,"not two committed bids");
        vm.warp(opens);
        vm.prank(observer); r.open(B,B,budget,saltB,refB);
    }
    function settle() private {vm.prank(observer); r.finish();}
    function openCheap() private {vm.prank(observer); r.open(A,A,cheap,saltA,refA);}
    function testExpensiveOpened_CheapCommitted_RefundExactlyAtExpiry() public {
        vm.warp(expiry-1);
        vm.expectRevert(); settle();
        (,,,uint256 x) = r.entries(A);
        (,,,uint256 y) = r.entries(B);
        require(x==0 && y==budget && !r.done(),"registered is not opened");
        require(cash.balanceOf(address(r))==budget && cash.balanceOf(address(this))==0,"early refund");
        require(cash.balanceOf(A)==0 && cash.balanceOf(B)==0 && cash.balanceOf(observer)==0,"early payout");
        vm.warp(expiry);
        vm.expectRevert(); openCheap(); // Opening is not allowed at the expiry second.
        settle();
        require(r.done() && cash.balanceOf(address(r))==0 && cash.balanceOf(address(this))==budget,"refund missing");
        require(cash.balanceOf(A)==0 && cash.balanceOf(B)==0 && cash.balanceOf(observer)==0,"incorrect recipient");
        vm.expectRevert(); settle();
        require(cash.balanceOf(address(this))==budget,"duplicate refund");
    }
    function testSameCheapCommitmentOpenedOneSecondEarlier_WinsInsteadOfRefund() public {
        vm.warp(expiry-1); openCheap();
        vm.warp(expiry); settle();
        require(r.done() && cash.balanceOf(A)==cheap && cash.balanceOf(address(this))==budget-cheap,"valid lower bid lost");
        require(cash.balanceOf(B)==0 && cash.balanceOf(observer)==0 && cash.balanceOf(address(r))==0,"bad distribution");
        vm.expectRevert(); settle();
    }
}
