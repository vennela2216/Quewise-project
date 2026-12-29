// package com.queuewise.service.dsa;

// import org.springframework.stereotype.Component;

// @Component
// public class RecoveryPositionCalculator {

//     public int calculatePosition(
//             int queueSize,
//             double averageServiceMinutes
//     ) {

//         if (queueSize < 0) {
//             throw new IllegalArgumentException(
//                     "Queue size cannot be negative"
//             );
//         }

//         if (!Double.isFinite(averageServiceMinutes)
//                 || averageServiceMinutes <= 0) {

//             throw new IllegalArgumentException(
//                     "Average service time must be positive"
//             );
//         }

//         int calculatedPosition =
//                 (int) Math.ceil(
//                         10.0 / averageServiceMinutes
//                 );

//         int recoveryPosition =
//                 Math.max(2, calculatedPosition);

//         return Math.min(
//                 queueSize,
//                 recoveryPosition
//         );
//     }
// }