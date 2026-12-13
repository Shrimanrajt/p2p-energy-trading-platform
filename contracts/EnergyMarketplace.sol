// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

/**
 * @title EnergyMarketplace
 * @dev P2P Energy Trading Smart Contract on Polygon Amoy
 * @notice Enables trustless peer-to-peer energy trading with instant MATIC settlement
 */
contract EnergyMarketplace is ReentrancyGuard, Ownable {

    // ============================================================
    // STRUCTS
    // ============================================================
    struct Listing {
        uint256 id;
        address payable seller;
        uint256 energyAmount;    // in Wh (watt-hours, 3 decimals precision)
        uint256 pricePerKWh;     // in Wei
        bool isActive;
        uint256 filledAmount;    // partial fill tracking
        uint256 createdAt;
    }

    // ============================================================
    // STATE VARIABLES
    // ============================================================
    uint256 public nextListingId;
    uint256 public platformFeePercent = 1; // 1% platform fee
    uint256 public totalTrades;
    uint256 public totalEnergyTraded; // in Wh

    mapping(uint256 => Listing) public listings;
    mapping(address => uint256[]) public sellerListings;
    mapping(address => uint256) public nonces; // replay attack prevention
    uint256[] public listingIds; // Array to store all listing IDs

    // ============================================================
    // EVENTS
    // ============================================================
    event EnergyListed(
        uint256 indexed id,
        address indexed seller,
        uint256 amount,
        uint256 price,
        uint256 timestamp
    );

    event EnergyBought(
        uint256 indexed id,
        address indexed buyer,
        address indexed seller,
        uint256 amount,
        uint256 totalPaid,
        uint256 timestamp
    );

    event ListingCancelled(
        uint256 indexed id,
        address indexed seller,
        uint256 timestamp
    );

    event PlatformFeeUpdated(uint256 newFee);

    // ============================================================
    // MODIFIERS
    // ============================================================
    modifier listingExists(uint256 _id) {
        require(_id < nextListingId, "Listing does not exist");
        _;
    }

    modifier onlySeller(uint256 _id) {
        require(listings[_id].seller == msg.sender, "Not the seller");
        _;
    }

    // ============================================================
    // CONSTRUCTOR
    // ============================================================
    constructor() Ownable(msg.sender) {}

    // ============================================================
    // CORE FUNCTIONS
    // ============================================================

    /**
     * @dev List energy for sale
     * @param _amount Energy amount in Wh
     * @param _pricePerKWh Price per kWh in Wei
     */
    function listEnergy(uint256 _amount, uint256 _pricePerKWh) external {
        require(_amount > 0, "Amount must be greater than 0");
        require(_pricePerKWh > 0, "Price must be greater than 0");
        require(_amount <= 1000000, "Amount exceeds maximum (1000 kWh)");

        uint256 listingId = nextListingId;

        listings[listingId] = Listing({
            id: listingId,
            seller: payable(msg.sender),
            energyAmount: _amount,
            pricePerKWh: _pricePerKWh,
            isActive: true,
            filledAmount: 0,
            createdAt: block.timestamp
        });

        sellerListings[msg.sender].push(listingId);
        listingIds.push(listingId);

        emit EnergyListed(listingId, msg.sender, _amount, _pricePerKWh, block.timestamp);

        nextListingId++;
    }

    /**
     * @dev Buy energy from a listing - transfers MATIC instantly to seller
     * @param _id Listing ID to purchase
     */
    function buyEnergy(uint256 _id) external payable nonReentrant listingExists(_id) {
        Listing storage listing = listings[_id];

        require(listing.isActive, "Listing is not active");
        require(listing.seller != msg.sender, "Cannot buy your own listing");

        // Calculate total price: energyAmount (Wh) * pricePerKWh / 1000
        uint256 totalPrice = (listing.energyAmount * listing.pricePerKWh) / 1000;
        require(msg.value >= totalPrice, "Insufficient MATIC sent");

        // Mark listing as sold
        listing.isActive = false;
        listing.filledAmount = listing.energyAmount;

        // Calculate platform fee
        uint256 platformFee = (msg.value * platformFeePercent) / 100;
        uint256 sellerAmount = msg.value - platformFee;

        // Transfer MATIC to seller instantly
        listing.seller.transfer(sellerAmount);

        // Refund excess payment
        if (msg.value > totalPrice) {
            payable(msg.sender).transfer(msg.value - totalPrice);
        }

        totalTrades++;
        totalEnergyTraded += listing.energyAmount;

        emit EnergyBought(
            _id,
            msg.sender,
            listing.seller,
            listing.energyAmount,
            msg.value,
            block.timestamp
        );
    }

    /**
     * @dev Cancel an active listing
     * @param _id Listing ID to cancel
     */
    function cancelListing(uint256 _id) external listingExists(_id) onlySeller(_id) {
        require(listings[_id].isActive, "Listing is already inactive");

        listings[_id].isActive = false;

        emit ListingCancelled(_id, msg.sender, block.timestamp);
    }

    // ============================================================
    // VIEW FUNCTIONS
    // ============================================================

    /**
     * @dev Get listing details
     */
    function getListing(uint256 _id) external view listingExists(_id) returns (Listing memory) {
        return listings[_id];
    }

    /**
     * @dev Get all listing IDs for a seller
     */
    function getSellerListings(address _seller) external view returns (uint256[] memory) {
        return sellerListings[_seller];
    }

    /**
     * @dev Calculate total price for a listing
     */
    function calculateTotalPrice(uint256 _id) external view listingExists(_id) returns (uint256) {
        Listing memory listing = listings[_id];
        return (listing.energyAmount * listing.pricePerKWh) / 1000;
    }

    /**
     * @dev Get platform statistics
     */
    function getPlatformStats() external view returns (
        uint256 _totalListings,
        uint256 _totalTrades,
        uint256 _totalEnergyTraded
    ) {
        return (nextListingId, totalTrades, totalEnergyTraded);
    }

    // ============================================================
    // ADMIN FUNCTIONS
    // ============================================================

    /**
     * @dev Update platform fee (max 5%)
     */
    function updatePlatformFee(uint256 _newFee) external onlyOwner {
        require(_newFee <= 5, "Fee cannot exceed 5%");
        platformFeePercent = _newFee;
        emit PlatformFeeUpdated(_newFee);
    }

    /**
     * @dev Withdraw accumulated platform fees
     */
    function withdrawFees() external onlyOwner {
        uint256 balance = address(this).balance;
        require(balance > 0, "No fees to withdraw");
        payable(owner()).transfer(balance);
    }

    /**
     * @dev Get all active listings
     * @return Array of all active listings
     */
    function getAllListings() external view returns (Listing[] memory) {
        uint256 activeCount = 0;
        
        // First count active listings
        for (uint256 i = 0; i < listingIds.length; i++) {
            if (listings[listingIds[i]].isActive) {
                activeCount++;
            }
        }
        
        // Create result array
        Listing[] memory result = new Listing[](activeCount);
        uint256 index = 0;
        
        // Fill with active listings
        for (uint256 i = 0; i < listingIds.length; i++) {
            if (listings[listingIds[i]].isActive) {
                result[index] = listings[listingIds[i]];
                index++;
            }
        }
        
        return result;
    }

    receive() external payable {}
}
