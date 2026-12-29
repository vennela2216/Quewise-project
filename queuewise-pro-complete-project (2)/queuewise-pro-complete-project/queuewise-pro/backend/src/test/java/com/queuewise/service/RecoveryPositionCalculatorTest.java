// package com.queuewise.service;

// import com.queuewise.service.dsa.RecoveryPositionCalculator;

// import org.junit.jupiter.api.BeforeEach;
// import org.junit.jupiter.api.Test;

// import static org.junit.jupiter.api.Assertions.*;

// class RecoveryPositionCalculatorTest {

//     private RecoveryPositionCalculator calculator;

//     @BeforeEach
//     void setUp() {
//         calculator = new RecoveryPositionCalculator();
//     }

//     @Test
//     void shouldCalculateNormalRecoveryPosition() {

//         int result = calculator.calculatePosition(
//                 10,
//                 5.0
//         );

//         assertEquals(2, result);
//     }

//     @Test
//     void shouldRespectMinimumRecoveryPosition() {

//         int result = calculator.calculatePosition(
//                 10,
//                 8.0
//         );

//         assertEquals(2, result);
//     }

//     @Test
//     void shouldNotExceedQueueSize() {

//         int result = calculator.calculatePosition(
//                 3,
//                 1.0
//         );

//         assertEquals(3, result);
//     }

//     @Test
//     void shouldHandleEmptyQueue() {

//         int result = calculator.calculatePosition(
//                 0,
//                 5.0
//         );

//         assertEquals(0, result);
//     }

//     @Test
//     void shouldRejectInvalidAverageTime() {

//         assertThrows(
//                 IllegalArgumentException.class,
//                 () -> calculator.calculatePosition(
//                         10,
//                         0
//                 )
//         );
//     }

//     @Test
//     void shouldRejectNegativeQueueSize() {

//         assertThrows(
//                 IllegalArgumentException.class,
//                 () -> calculator.calculatePosition(
//                         -1,
//                         5.0
//                 )
//         );
//     }
// }